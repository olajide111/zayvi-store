import { createHmac } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { parseMerchantCheckoutProduct } from "./merchant-first-product";
import { finishPreviewStock, readExpiredPreviewHolds, releaseExpiredSquareHold, type PreviewStockScope } from "./merchant-preview-stock-db";
import { parsePreviewStockReleaseReason } from "./merchant-preview-stock-history";
import { parseSquareStockIds, parseSquareStockQuote, type PreviewStockHold } from "./merchant-preview-stock";
import { recordMerchantSquareOrder } from "./merchant-square-orders-db";
import { parseTestCheckoutOrder, parseTestCheckoutPayment, type TestCheckoutPayment } from "./merchant-test-checkout";
import { writeTestCheckoutOrder } from "./merchant-test-checkout-db";
import type { createStoreDatabaseAdapters, StoreDatabaseClient } from "./store-database";
import { parsePreviewStockRun, type PreviewStockRun } from "./merchant-preview-stock-status";
import { recordPreviewStockRun } from "./merchant-preview-stock-status-db";

export const previewStockSweepOperation = "merchant.stock.sweep";
export type PreviewStockSweepRequest = { operation: typeof previewStockSweepOperation; proof: string };
type SweepCommand = { action: "list" } | { action: "report"; run: PreviewStockRun } |
  { action: "release-square"; reference: string; square: NonNullable<PreviewStockHold["square"]> } |
  { action: "record-square"; reference: string; square: NonNullable<PreviewStockHold["square"]>; paymentId: string; amountMinor: number } |
  { action: "record-kredal" | "release-kredal"; payment: TestCheckoutPayment };
const claims = { issuer: "urn:zayvi:preview:stock-worker", audience: "urn:zayvi:preview:merchant-stock-db", typ: "zayvi-stock-sweep+jwt" };
const batchSize = 4;

function key(proofKey: Uint8Array) {
  return createHmac("sha256", proofKey).update("zayvi:preview:stock-sweep:v1").digest();
}

export function createRemotePreviewStockSweep(proofKey: Uint8Array, subject: string, invoke: (event: PreviewStockSweepRequest) => Promise<unknown>) {
  return async (command: SweepCommand) => {
    const proof = await new SignJWT({ command }).setProtectedHeader({ alg: "HS256", typ: claims.typ })
      .setIssuer(claims.issuer).setAudience(claims.audience).setSubject(subject).setIssuedAt().setExpirationTime("30s").sign(key(proofKey));
    return invoke({ operation: previewStockSweepOperation, proof });
  };
}

async function findKredalHold(client: StoreDatabaseClient, scope: PreviewStockScope, holds: PreviewStockHold[]) {
  if (!holds.some(hold => hold.market === "NG")) return null;
  const { rows: [row] } = await client.query(`
    SELECT s.setup_profile->'merchantTestCheckout' AS checkout, EXISTS (
      SELECT 1 FROM public.commerce_payment_connections c WHERE c.tenant_id=s.tenant_id AND c.store_id=s.id
        AND c.platform='kredal' AND c.status='active' AND c.metadata->>'mode'='test'
        AND c.external_connection_id=s.setup_profile->'merchantTestCheckout'->>'connectionId'
    ) AS "connectionActive"
    FROM public.stores s WHERE s.tenant_id=$1 AND s.id=$2
  `, [scope.tenantId, scope.storeId]);
  const order = parseTestCheckoutOrder(row?.checkout);
  if (!order?.payeeVerified || (order.payment && (order.payment.status !== "pending" || row.connectionActive !== true)) ||
      !order.stockHeldUntil || order.stockHeldUntil > Date.now() ||
      !holds.some(hold => hold.market === "NG" && hold.reference === order.reference && hold.productId === order.productId &&
      hold.sku === order.quote.variant?.sku)) return null;
  return order;
}

export function createPrivatePreviewStockSweep(proofKey: Uint8Array, providerIssuer: string,
  lookup: Pick<StoreDatabaseClient, "query">, database: ReturnType<typeof createStoreDatabaseAdapters>) {
  return async (event: PreviewStockSweepRequest) => {
    if (typeof event.proof !== "string" || event.proof.length > 4096) throw new Error("Invalid stock sweep request.");
    const { payload } = await jwtVerify(event.proof, key(proofKey), {
      ...claims, algorithms: ["HS256"], maxTokenAge: "30s", requiredClaims: ["iat", "exp", "sub"],
    });
    const subject = parseMerchantCheckoutProduct(payload.sub);
    const command = payload.command as SweepCommand | undefined;
    if (!subject || !command || !["list", "report", "release-square", "record-square", "release-kredal", "record-kredal"].includes(command.action)) {
      throw new Error("Invalid stock sweep request.");
    }
    const { rows } = await lookup.query("SELECT tenant_id, store_id FROM zayvi_registration.find_store($1, $2)", [providerIssuer, subject]);
    const tenantId = parseMerchantCheckoutProduct(rows[0]?.tenant_id);
    const storeId = parseMerchantCheckoutProduct(rows[0]?.store_id);
    if (rows.length !== 1 || !tenantId || !storeId) throw new Error("Stock sweep owner is not registered.");
    const scope = { tenantId, storeId };
    return database.transactions.withTenantTransaction(tenantId, () => database.withTenantClient(tenantId, async client => {
      const { rows: [store] } = await client.query(`SELECT name FROM public.stores
        WHERE tenant_id=$1 AND id=$2 AND (slug='ola' OR lower(btrim(name))='ola') AND status IN ('draft','active')
        FOR NO KEY UPDATE`, [tenantId, storeId]);
      if (typeof store?.name !== "string") throw new Error("Ola Preview stock sweep is unavailable.");
      if (command.action === "report") {
        const run = parsePreviewStockRun(command.run);
        return Boolean(run && await recordPreviewStockRun(client, scope, run));
      }
      if (command.action === "release-square") {
        const square = parseSquareStockIds(command.square);
        const reference = parseMerchantCheckoutProduct(command.reference);
        return Boolean(square && reference && await releaseExpiredSquareHold(client, scope, reference, square));
      }
      const holds = await readExpiredPreviewHolds(client, scope);
      if (command.action === "record-square") {
        const square = parseSquareStockIds(command.square);
        const reference = parseMerchantCheckoutProduct(command.reference);
        if (!square || !reference || typeof command.paymentId !== "string" || !/^[A-Za-z0-9_-]{1,192}$/.test(command.paymentId)) return false;
        const hold = holds.find(item => item.market === "GB" && item.reference === reference &&
          item.square?.orderId === square.orderId && item.square.linkId === square.linkId);
        const quote = parseSquareStockQuote(hold?.squareQuote);
        if (!hold || !quote || quote.manualVariant.sku !== hold.sku || command.amountMinor !== quote.priceMinor + quote.deliveryMinor) return false;
        return recordMerchantSquareOrder(client, { tenantId, store: { id: storeId } }, {
          ...quote, storeId, productId: hold.productId, stockAttempt: reference, squareOrderId: square.orderId,
          paymentId: command.paymentId, amountMinor: command.amountMinor,
        });
      }
      const kredal = await findKredalHold(client, scope, holds);
      if (command.action === "release-kredal" || command.action === "record-kredal") {
        const payment = parseTestCheckoutPayment(command.payment);
        if (!kredal?.payment || !payment || payment.reference !== kredal.reference ||
            payment.paymentId !== kredal.payment.paymentId) return false;
        if (command.action === "record-kredal" ? payment.status !== "paid" : !parsePreviewStockReleaseReason(payment.status)) return false;
        return writeTestCheckoutOrder(client, tenantId, storeId, { ...kredal, payment });
      }
      // Checkout only gives the buyer a link after saving the provider payment.
      // This row is locked, so a late save either wins first or sees the retired reference.
      let unopenedReleased = false;
      if (kredal && !kredal.payment) {
        unopenedReleased = await finishPreviewStock(client, scope, kredal.reference, { market: "NG" }, { unpaid: "checkout_not_opened" });
        if (unopenedReleased) await client.query(`UPDATE public.stores
          SET setup_profile=setup_profile - 'merchantTestCheckout' WHERE tenant_id=$1 AND id=$2`, [tenantId, storeId]);
      }
      const candidates = holds.filter(hold => hold.market === "GB" && hold.square);
      // Older unconfirmed payments must not block checks for other expired holds.
      const offset = Math.floor(Date.now() / 60000) % (candidates.length || 1);
      const square = [...candidates.slice(offset), ...candidates.slice(0, offset)].slice(0, batchSize)
        .map(({ reference, square, squareQuote }) => ({ reference, square,
          ...(squareQuote ? { amountMinor: squareQuote.priceMinor + squareQuote.deliveryMinor } : {}),
        }));
      return { square, kredal: kredal?.payment ? kredal : null, ...(unopenedReleased ? { unopenedReleased } : {}),
        seller: { id: storeId, name: store.name } };
    }));
  };
}
