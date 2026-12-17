// Run with the Preview AWS operator session after deploying the reviewed db-bootstrap bundle.
"use strict";

const { execFileSync } = require("node:child_process");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const account = "001961766018";
const region = "eu-west-2";
const pool = "eu-west-2_74NzlOPt6";
const bootstrap = "arn:aws:lambda:" + region + ":" + account + ":function:zayvi-preview-db-bootstrap";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function aws(args) {
  return JSON.parse(execFileSync("aws", [...args, "--region", region, "--output", "json", "--no-cli-pager"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }));
}

function run([mode, email, storeId, ...rest]) {
  if (!["--check", "--link"].includes(mode) || !email || email.length > 254 ||
      !/^[^\s@]+@[^\s@]+$/.test(email) || ((mode === "--link" || storeId !== undefined) && !uuid.test(storeId ?? "")) || rest.length) {
    throw new Error("Usage: node infra/scripts/link-preview-hammy-owner.cjs --check|--link <merchant-email> [existing-hammy-store-id, required for --link]");
  }

  const operator = aws(["sts", "get-caller-identity"]);
  if (operator.Account !== account) throw new Error("Use the Zayvi Preview AWS account.");

  const user = aws(["cognito-idp", "admin-get-user", "--user-pool-id", pool, "--username=" + email]);
  const attributes = new Map(user.UserAttributes.map(({ Name, Value }) => [Name, Value]));
  const subject = attributes.get("sub");
  const verifiedEmail = attributes.get("email");
  if (!user.Enabled || user.UserStatus !== "CONFIRMED" || attributes.get("email_verified") !== "true" ||
      verifiedEmail?.toLowerCase() !== email.toLowerCase() || !uuid.test(subject ?? "")) {
    throw new Error("The account must be enabled and confirmed with a verified email in the Preview merchant pool.");
  }

  const dir = mkdtempSync(join(tmpdir(), "zayvi-hammy-"));
  try {
    const payload = join(dir, "request.json");
    const output = join(dir, "result.json");
    writeFileSync(payload, JSON.stringify({ action: "hammy-owner-link", storeId: storeId ?? null, subject, email: verifiedEmail, apply: mode === "--link" }), { mode: 0o600 });
    const invocation = aws(["lambda", "invoke", "--function-name", bootstrap, "--payload", "fileb://" + payload, output]);
    const result = JSON.parse(readFileSync(output, "utf8"));
    if (invocation.FunctionError || !uuid.test(result.storeId ?? "") || (storeId && result.storeId !== storeId)) {
      throw new Error(result.errorMessage ?? "Hammy's merchant binding could not be verified.");
    }
    const expected = mode === "--link" ? "linked" : "ready_to_link";
    if (![expected, "already_linked"].includes(result.status)) throw new Error("Unexpected Hammy owner link result.");
    console.log(JSON.stringify({ status: result.status, storeId: result.storeId, authenticatorEnrolled: user.UserMFASettingList?.includes("SOFTWARE_TOKEN_MFA") ?? false }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

try {
  run(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
