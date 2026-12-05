import { createHmac } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { KredalPayment } from "./kredal-pay";
import { kredalSellerBinding } from "./kredal-seller-binding";
import { parseMerchantCheckoutProduct } from "./merchant-first-product";
import { parseTestCheckoutOrder } from "./merchant-test-checkout";
import type { createStoreDatabaseAdapters, StoreDatabaseClient } from "./store-database";

const operation = "merchant.checkout.confirm";
const issuer = "urn:zayvi:preview:merchant-checkout-webhook";
const audience = "urn:zayvi:preview:merchant-checkout-db";
const referencePattern = /^zayvi-test-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;

export type MerchantCheckoutConfirmationRequest = { version: 1; operation: typeof operation; proof: string };
type PaymentIdentity = { reference: string; paymentId: string; connectionId: string; sellerRef: string };
type ConfirmedPayment = PaymentIdentity & { amountMinor: number; payee: string };

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isMerchantCheckoutReference(value: unknown): value is string {
  return typeof value === "string" && referencePattern.test(value);
}

function paymentIdentity(value: unknown): PaymentIdentity | null {
  if (!record(value)) return null;
  const { reference, paymentId, connectionId } = value;
  const sellerRef = parseMerchantCheckoutProduct(value.sellerRef);
  if (!sellerRef || !isMerchantCheckoutReference(reference) ||
      typeof paymentId !== "string" || !/^rq_[A-Za-z0-9._:-]{1,180}$/u.test(paymentId) ||
      typeof connectionId !== "string" || !/^kc_[A-Za-z0-9._:-]{1,180}$/u.test(connectionId)) return null;
  return { reference, paymentId, connectionId, sellerRef };
}

export function readMerchantCheckoutPaidEvent(value: unknown) {
  if (!record(value) || value.type !== "payment.paid" || value.livemode !== false ||
      typeof value.id !== "string" || !/^evt_[A-Za-z0-9._:-]{1,180}$/u.test(value.id) ||
      typeof value.sequence !== "number" || !Number.isSafeInteger(value.sequence) ||
      value.sequence < 0 || !record(value.data)) return null;
  return paymentIdentity({
    reference: value.data.reference,
    paymentId: value.data.id,
    connectionId: value.data.connection_id,
    sellerRef: value.data.seller_ref,
  });
}

export function confirmMerchantCheckoutProviderPayment(expected: PaymentIdentity, provider: KredalPayment, connection: unknown): ConfirmedPayment | null {
  const payee = record(connection) ? connection.business_name : null;
  if (typeof payee !== "string" || !payee.trim() || payee.length > 512 ||
    kredalSellerBinding(connection, expected.connectionId, { id: expected.sellerRef, name: payee }) !== "active") return null;
  if (provider.reference !== expected.reference || provider.id !== expected.paymentId ||
      provider.currency?.toUpperCase() !== "NGN" || typeof provider.amount_minor !== "number" ||
      !Number.isSafeInteger(provider.amount_minor) || provider.amount_minor <= 0 ||
      provider.payment_state?.trim().toLowerCase() !== "succeeded") return null;
  return { ...expected, amountMinor: provider.amount_minor, payee };
}

function confirmationKey(secret: Uint8Array) {
  if (secret.byteLength !== 32) throw new Error("A merchant proof key is required.");
  return createHmac("sha256", secret).update("zayvi:preview:merchant:checkout-webhook:v1").digest();
}

export function createRemoteMerchantCheckoutConfirmation(
  secret: Uint8Array, invoke: (message: MerchantCheckoutConfirmationRequest) => Promise<unknown>,
) {
  const key = confirmationKey(secret);
  return async (payment: ConfirmedPayment) => {
    const now = Math.floor(Date.now() / 1000);
    const proof = await new SignJWT({ operation, payment }).setProtectedHeader({ alg: "HS256", typ: "zayvi-merchant-checkout-confirm+jwt" })
      .setIssuer(issuer).setAudience(audience).setIssuedAt(now).setExpirationTime(now + 15).sign(key);
    const reply = await invoke({ version: 1, operation, proof });
    if (!record(reply) || reply.version !== 1 || reply.ok !== true ||
        (reply.outcome !== "confirmed" && reply.outcome !== "ignored")) {
      throw new Error("Merchant checkout confirmation is unavailable.");
    }
    return reply.outcome;
  };
}

export function createPrivateMerchantCheckoutConfirmation(
  secret: Uint8Array,
  lookup: Pick<StoreDatabaseClient, "query">,
  database: ReturnType<typeof createStoreDatabaseAdapters>,
) {
  const key = confirmationKey(secret);
  return async (event: unknown) => {
    if (!record(event) || event.version !== 1 || event.operation !== operation ||
        typeof event.proof !== "string" || event.proof.length > 4096) {
      throw new Error("Invalid merchant checkout confirmation.");
    }
    const { payload } = await jwtVerify(event.proof, key, {
      algorithms: ["HS256"], issuer, audience, typ: "zayvi-merchant-checkout-confirm+jwt",
      maxTokenAge: "15s", requiredClaims: ["iat", "exp"],
    });
    const expiresAt = Number(payload.exp);
    const payment = paymentIdentity(payload.payment);
    const amountMinor = record(payload.payment) ? payload.payment.amountMinor : null;
    const payee = record(payload.payment) ? payload.payment.payee : null;
    if (payload.operation !== operation || !payment || typeof payee !== "string" || payee.length > 512 || typeof amountMinor !== "number" ||
        !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new Error("Invalid verified merchant payment.");
    }
    const { rows } = await lookup.query(
      "SELECT tenant_id, store_id FROM zayvi_test_checkout.resolve_store($1)", [payment.reference],
    );
    if (rows.length === 0 || rows[0].store_id !== payment.sellerRef) return { version: 1, ok: true, outcome: "ignored" };
    const [{ tenant_id: tenantId, store_id: storeId }] = rows;
    if (rows.length !== 1 || typeof tenantId !== "string" || typeof storeId !== "string") {
      throw new Error("Invalid merchant checkout identity.");
    }

    const outcome = await database.transactions.withTenantTransaction(tenantId, () =>
      database.withTenantClient(tenantId, async (client) => {
        const result = await client.query(`
          SELECT name, setup_profile->'merchantTestCheckout' AS checkout
          FROM public.stores
          WHERE tenant_id=$1::uuid AND id=$2::uuid AND status IN ('draft', 'active')
          FOR NO KEY UPDATE
        `, [tenantId, storeId]);
        if (expiresAt <= Math.floor(Date.now() / 1000)) throw new Error("Merchant payment proof expired.");
        const store = result.rows[0];
        if (typeof store?.name !== "string" || kredalSellerBinding({
          id: payment.connectionId, status: "active", seller_ref: payment.sellerRef, business_name: payee,
        }, payment.connectionId, { id: storeId, name: store.name }) !== "active") return "ignored";
        const order = parseTestCheckoutOrder(store.checkout);
        if (!order?.payeeVerified || order.reference !== payment.reference || order.connectionId !== payment.connectionId ||
            order.quote.priceMinor + order.quote.deliveryMinor !== amountMinor ||
            (order.payment && order.payment.paymentId !== payment.paymentId)) return "ignored";
        if (order.payment?.status === "paid") return "confirmed";
        if (order.payment && order.payment.status !== "pending") return "ignored";

        const updated = await client.query(`
          UPDATE public.stores AS s
          SET setup_profile=jsonb_set(s.setup_profile,'{merchantTestCheckout,payment}',$3::jsonb)
          WHERE s.tenant_id=$1::uuid AND s.id=$2::uuid
            AND EXISTS (
              SELECT 1 FROM public.commerce_payment_connections AS c
              WHERE c.tenant_id=s.tenant_id AND c.store_id=s.id AND c.platform='kredal'
                AND c.external_connection_id=$4 AND c.status='active' AND c.metadata->>'mode'='test'
            )
          RETURNING s.id
        `, [tenantId, storeId, JSON.stringify({ reference: payment.reference,
          paymentId: payment.paymentId, checkoutUrl: null, status: "paid" }), payment.connectionId]);
        return updated.rows.length === 1 ? "confirmed" : "ignored";
      }));
    return { version: 1, ok: true, outcome };
  };
}
