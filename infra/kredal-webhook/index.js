/* eslint-disable @typescript-eslint/no-require-imports -- Shared CommonJS code for the AWS Lambda archive. */
const { GetSecretValueCommand, SecretsManagerClient } = require("@aws-sdk/client-secrets-manager");
const { InvokeCommand, LambdaClient } = require("@aws-sdk/client-lambda");
const {
  parseKredalSignatureHeader,
  verifyKredalWebhookSignature,
} = require("./kredal-signature.cjs");

const secrets = new SecretsManagerClient({});
const lambda = new LambdaClient({});
const toleranceSeconds = 300;
let cachedSecret;
let secretExpiresAt = 0;
let relayToken;
let relayTokenExpiresAt = 0;

function respond(statusCode, body) {
  if (statusCode >= 500) console.error(JSON.stringify({ event: "kredal_webhook_server_error", statusCode }));
  return {
    statusCode,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
    body: JSON.stringify(body),
  };
}

async function getSigningSecret() {
  if (cachedSecret && secretExpiresAt > Date.now()) return cachedSecret;

  const { SecretString } = await secrets.send(
    new GetSecretValueCommand({ SecretId: process.env.KREDAL_WEBHOOK_SECRET_ARN })
  );
  if (!SecretString || !SecretString.trim()) {
    throw new Error("Kredal signing secret is empty");
  }

  cachedSecret = SecretString;
  secretExpiresAt = Date.now() + 60_000;
  return cachedSecret;
}

async function getPreviewRelayToken() {
  if (relayToken && relayTokenExpiresAt > Date.now()) return relayToken;
  const secretArn = process.env.ZAYVI_PREVIEW_RELAY_SECRET_ARN;
  if (!secretArn) return undefined;
  const { SecretString } = await secrets.send(
    new GetSecretValueCommand({ SecretId: secretArn }),
    { abortSignal: AbortSignal.timeout(3000) }
  );
  if (typeof SecretString !== "string" || !/^[!-~]{16,512}$/.test(SecretString)) {
    throw new Error("Preview relay credential is invalid.");
  }
  relayToken = SecretString;
  relayTokenExpiresAt = Date.now() + 60_000;
  return relayToken;
}

const squareWebhookPath = "/api/payments/square/webhook";

async function forwardSquareWebhook(request) {
  const signature = request.headers?.["x-square-hmacsha256-signature"];
  if (typeof signature !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(signature)) {
    return respond(403, { error: "Invalid event signature." });
  }

  const body = Buffer.from(request.body || "", request.isBase64Encoded ? "base64" : "utf8");
  if (body.length > 64 * 1024) return respond(413, { error: "Event too large." });

  try {
    const token = await getPreviewRelayToken();
    if (!token) throw new Error("Preview relay credential is missing.");
    // Square signs the original bytes and the registered API Gateway URL. Vercel
    // checks both before looking up a Square payment or writing to the ledger.
    const result = await fetch("https://preview.zayvi.store" + squareWebhookPath, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-square-hmacsha256-signature": signature,
        "x-vercel-protection-bypass": token,
      },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(18_000),
    });
    if (result.status === 403) return respond(403, { error: "Invalid event signature." });
    if (result.status === 400) return respond(400, { error: "Invalid Square event." });
    if (result.status !== 200 || (await result.json()).received !== true) {
      throw new Error("Square webhook acknowledgement was not received.");
    }
    return respond(200, { received: true });
  } catch {
    console.error(JSON.stringify({ event: "square_webhook_relay_error" }));
    return respond(503, { error: "Square webhook delivery incomplete." });
  }
}

exports.handler = async (request) => {
  if (
    request.requestContext?.http?.method !== "POST" ||
    request.routeKey !== "POST /api/payments/kredal/webhook" ||
    request.rawPath !== "/api/payments/kredal/webhook"
  ) {
    return respond(404, { error: "Unknown webhook route." });
  }

  // The Preview gateway already exposes this ingress. The signing headers
  // select the independent provider validators before any payment processing.
  if (request.headers?.["x-square-hmacsha256-signature"] !== undefined) {
    if (request.headers?.["x-kredal-signature"] !== undefined) {
      return respond(400, { error: "Conflicting webhook signatures." });
    }
    return forwardSquareWebhook(request);
  }

  const signatureHeader = request.headers?.["x-kredal-signature"];
  const signature = parseKredalSignatureHeader(signatureHeader);
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!signature || Math.abs(nowSeconds - signature.timestamp) > toleranceSeconds) {
    return respond(401, { error: "Invalid or stale Kredal signature." });
  }

  const rawBody = request.isBase64Encoded
    ? Buffer.from(request.body || "", "base64").toString("utf8")
    : request.body || "";
  if (Buffer.byteLength(rawBody, "utf8") > 1024 * 1024) {
    return respond(413, { error: "Kredal event exceeds the maximum body size." });
  }

  try {
    const secret = await getSigningSecret();
    if (!verifyKredalWebhookSignature({ rawBody, signatureHeader, secret, nowSeconds, toleranceSeconds })) {
      return respond(401, { error: "Invalid or stale Kredal signature." });
    }
  } catch {
    console.error("Kredal webhook signing secret could not be loaded");
    return respond(503, { error: "Kredal webhook verification is unavailable." });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return respond(400, { error: "Invalid Kredal webhook payload." });
  }

  if (payload?.type === "test") {
    return payload.livemode === false && payload.business_id === null &&
      payload.data?.object === "test" && payload.data.connection_id == null
      ? respond(200, { received: true })
      : respond(400, { error: "Unsupported Kredal test event." });
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload) ||
    payload.livemode !== false ||
    !Number.isSafeInteger(payload.sequence) ||
    payload.sequence < 0
  ) {
    return respond(400, { error: "Unsupported Kredal test event envelope." });
  }

  try {
    // Only merchant test payments use the session-independent Preview confirmation route.
    // Forward the original signed bytes so the receiving endpoint verifies Kredal again.
    if (process.env.MERCHANT_TEST_CHECKOUT_WEBHOOK === "true" &&
        payload.type === "payment.paid" &&
        typeof payload.data?.reference === "string" &&
        /^zayvi-test-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(payload.data.reference)) {
      const token = await getPreviewRelayToken();
      const result = await fetch("https://preview.zayvi.store/api/payments/kredal/merchant-test", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-kredal-signature": signatureHeader,
          ...(token ? { "x-vercel-protection-bypass": token } : {}),
        },
        body: rawBody, redirect: "error", signal: AbortSignal.timeout(18_000),
      });
      if (result.status !== 200 || (await result.json()).received !== true) {
        console.error("Merchant test checkout confirmation did not acknowledge the event", { statusCode: result.status });
        return respond(502, { error: "Merchant test event could not be confirmed." });
      }
      console.info("Merchant test checkout event acknowledged", { sequence: payload.sequence });
      return respond(200, { received: true });
    }

    const result = await lambda.send(new InvokeCommand({
      FunctionName: process.env.COMMERCE_LAMBDA_NAME,
      InvocationType: "RequestResponse",
      Payload: Buffer.from(JSON.stringify({
        version: "2.0",
        rawPath: "/payment-events/kredal",
        requestContext: { http: { method: "POST" } },
        body: JSON.stringify({ payload }),
      })),
    }));

    if (result.FunctionError) {
      throw new Error("Commerce Lambda invocation failed");
    }

    const { statusCode, body } = JSON.parse(Buffer.from(result.Payload).toString("utf8"));
    if (statusCode === 400) {
      return respond(400, { error: "Unsupported Kredal test event." });
    }
    if (statusCode !== 200) {
      console.error("Kredal webhook could not be persisted", { backendStatus: statusCode });
      return respond(502, { error: "Kredal event could not be persisted." });
    }

    const outcome = JSON.parse(body);
    if (outcome.duplicate) {
      console.info("Kredal webhook duplicate", { sequence: payload.sequence });
    } else if (outcome.ignored) {
      console.info("Kredal webhook ignored", { sequence: payload.sequence });
    } else if (outcome.applied) {
      console.info("Kredal webhook applied", { sequence: payload.sequence });
    } else {
      console.warn("Kredal webhook stored without applying an update", { sequence: payload.sequence });
    }
    return respond(200, { received: true });
  } catch {
    console.error("Kredal webhook storage request failed");
    return respond(502, { error: "Kredal event could not be persisted." });
  }
};
