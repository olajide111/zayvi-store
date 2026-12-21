import { listMerchantDraftProducts } from "./merchant-first-product-db";
import { previewStockHoldMs, previewVariantStockTotals, type PreviewStockHold, type PreviewVariantAvailability, type PreviewVariantStockTotals, type SquareStockCommand, type SquareStockResult } from "./merchant-preview-stock";
import { recordExpiredPreviewStockRelease } from "./merchant-preview-stock-history-db";
import type { PreviewStockReleaseReason } from "./merchant-preview-stock-history";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

export type PreviewStockScope = { tenantId: string; storeId: string };
type StockScope = PreviewStockScope;
type Stock = { holds: PreviewStockHold[]; used: Record<string, number>; sales: Record<string, string> };

async function readStock(client: StoreDatabaseClient, { tenantId, storeId }: StockScope, lock: boolean): Promise<Stock & { pendingKredalReference?: string }> {
  const { rows: [row] } = await client.query(`
    SELECT setup_profile->'merchantPreviewStock' AS stock,
      CASE WHEN setup_profile->'merchantTestCheckout'->'payment'->>'status' = 'pending'
      THEN setup_profile->'merchantTestCheckout'->>'reference' END AS "pendingKredalReference"
    FROM public.stores WHERE tenant_id=$1 AND id=$2
    ${lock ? "FOR NO KEY UPDATE" : ""}
  `, [tenantId, storeId]);
  if (!row) throw new Error("Preview store is unavailable.");
  if (row.stock === null || row.stock === undefined) return { holds: [], used: {}, sales: {} };
  const stock = row.stock as Partial<Stock>;
  if (!Array.isArray(stock.holds) || !stock.used || typeof stock.used !== "object" || Array.isArray(stock.used)) {
    throw new Error("Stored Preview stock is invalid.");
  }
  if (stock.sales !== undefined && (!stock.sales || typeof stock.sales !== "object" || Array.isArray(stock.sales))) {
    throw new Error("Stored Preview stock sales are invalid.");
  }
  return { holds: stock.holds, used: stock.used, sales: stock.sales ?? {},
    ...(typeof row.pendingKredalReference === "string" ? { pendingKredalReference: row.pendingKredalReference } : {}) };
}

async function saveStock(client: StoreDatabaseClient, scope: StockScope, { holds, used, sales }: Stock) {
  await client.query(`
    UPDATE public.stores SET setup_profile=jsonb_set(setup_profile,'{merchantPreviewStock}',$3::jsonb)
    WHERE tenant_id=$1 AND id=$2
  `, [scope.tenantId, scope.storeId, JSON.stringify({ holds, used, sales })]);
}

export async function readExpiredPreviewHolds(client: StoreDatabaseClient, scope: StockScope) {
  const { holds } = await readStock(client, scope, false);
  return holds.filter(hold => hold.expiresAt <= Date.now());
}

export async function releaseExpiredSquareHold(client: StoreDatabaseClient, scope: StockScope,
  reference: string, square: NonNullable<PreviewStockHold["square"]>) {
  const stock = await readStock(client, scope, true);
  const hold = stock.holds.find(item => item.market === "GB" && item.reference === reference && item.expiresAt <= Date.now() &&
    item.square?.orderId === square.orderId && item.square.linkId === square.linkId);
  if (!hold) return false;
  await recordExpiredPreviewStockRelease(client, scope, hold, "cancelled");
  stock.holds = stock.holds.filter(item => item !== hold);
  await saveStock(client, scope, stock);
  return true;
}

function stockKey({ market, productId, sku }: Pick<PreviewStockHold, "market" | "productId" | "sku">) {
  return `${market}:${productId}:${sku.toLowerCase()}`;
}

// Attached Square links and Kredal holds require provider reconciliation. Only
// an unattached Square hold can stop counting on its deadline alone.
function countsAgainstStock(hold: PreviewStockHold, now: number) {
  return hold.market !== "GB" || Boolean(hold.square) || hold.expiresAt > now;
}

export async function listMerchantDraftProductsWithPreviewStock(client: StoreDatabaseClient, context: StoreRequestContext) {
  const products = await listMerchantDraftProducts(client, context);
  if (!products.some(product => product.variants?.length)) return products;

  const stock = await readStock(client, { tenantId: context.tenantId, storeId: context.store.id }, false);
  const now = Date.now();
  const heldByVariant = new Map<string, number>();
  const expiryByVariant = new Map<string, number>();
  for (const hold of stock.holds) {
    if (!countsAgainstStock(hold, now)) continue;
    const key = stockKey(hold);
    heldByVariant.set(key, (heldByVariant.get(key) ?? 0) + 1);
    if (hold.square || (hold.market === "NG" && hold.reference === stock.pendingKredalReference)) {
      expiryByVariant.set(key, Math.min(expiryByVariant.get(key) ?? hold.expiresAt, hold.expiresAt));
    }
  }

  return products.map(product => {
    if (!product.variants?.length) return product;
    const previewStock: Record<string, PreviewVariantAvailability> = {};
    const previewStockTotals: Record<string, PreviewVariantStockTotals> = {};
    for (const variant of product.variants) {
      const key = stockKey({ market: product.market, productId: product.id, sku: variant.sku });
      const totals = previewVariantStockTotals(variant.stock, heldByVariant.get(key) ?? 0, stock.used[key] ?? 0);
      const nextHoldExpiry = expiryByVariant.get(key);
      previewStockTotals[variant.sku] = nextHoldExpiry === undefined ? totals : {
        ...totals, nextHoldExpiry, ...(nextHoldExpiry <= now ? { expiredHold: true } : {}),
      };
      if (variant.stock === 0) continue;
      if (totals.sold >= variant.stock) previewStock[variant.sku] = "sold-out";
      else if (totals.available === 0) previewStock[variant.sku] = "held";
    }
    return { ...product, previewStockTotals, ...(Object.keys(previewStock).length ? { previewStock } : {}) };
  });
}

export async function holdPreviewStock(client: StoreDatabaseClient, scope: StockScope,
  selection: Omit<PreviewStockHold, "expiresAt" | "square">, onHand: number, now = Date.now()): Promise<SquareStockResult> {
  const stock = await readStock(client, scope, true);
  const current = stock.holds.find(hold => hold.reference === selection.reference);
  const key = stockKey(selection);
  if (current) {
    return stockKey(current) === key && current.expiresAt > now
      ? { state: "held", expiresAt: current.expiresAt } : { state: "unavailable" };
  }

  stock.holds = stock.holds.filter(hold => countsAgainstStock(hold, now));
  const matching = stock.holds.filter(hold => stockKey(hold) === key);
  const remaining = onHand - (stock.used[key] ?? 0);
  if (remaining <= 0) return { state: "unavailable" };
  if (matching.length >= remaining) {
    const attached = matching.filter(hold => hold.square).sort((a, b) => a.expiresAt - b.expiresAt)[0];
    return { state: "blocked", ...(attached?.square ? { existing: {
      reference: attached.reference, square: attached.square, canExpire: attached.expiresAt <= now,
    } } : {}) };
  }

  const expiresAt = now + previewStockHoldMs;
  stock.holds.push({ ...selection, expiresAt });
  await saveStock(client, scope, stock);
  return { state: "held", expiresAt };
}

export async function finishPreviewStock(client: StoreDatabaseClient, scope: StockScope, reference: string,
  expected: { market: "NG" } | { market: "GB"; orderId: string; productId: string; sku: string },
  outcome?: { paidOrder: string } | { unpaid: PreviewStockReleaseReason; membershipId?: string }) {
  const stock = await readStock(client, scope, true);
  const hold = stock.holds.find(item => item.reference === reference);
  if (!hold || hold.market !== expected.market) return false;
  if (expected.market === "GB" && (hold.square?.orderId !== expected.orderId ||
      hold.productId !== expected.productId || hold.sku !== expected.sku)) return false;
  if (outcome && "paidOrder" in outcome) {
    const { paidOrder } = outcome;
    if (Object.hasOwn(stock.sales, paidOrder)) return false;
    const key = stockKey(hold);
    stock.used[key] = (stock.used[key] ?? 0) + 1;
    stock.sales[paidOrder] = key;
  } else if (outcome && hold.expiresAt <= Date.now()) {
    await recordExpiredPreviewStockRelease(client, scope, hold, outcome.unpaid, outcome.membershipId);
  }
  stock.holds = stock.holds.filter(item => item.reference !== reference);
  await saveStock(client, scope, stock);
  return true;
}

export async function restockPreviewSale(client: StoreDatabaseClient, scope: StockScope, orderReference: string) {
  const stock = await readStock(client, scope, true);
  const key = stock.sales[orderReference];
  if (typeof key !== "string") return false;
  const used = stock.used[key];
  if (!Number.isSafeInteger(used) || used < 1) return false;
  if (used === 1) delete stock.used[key];
  else stock.used[key] = used - 1;
  delete stock.sales[orderReference];
  await saveStock(client, scope, stock);
  return true;
}

export async function updateSquareStock(client: StoreDatabaseClient, context: StoreRequestContext, command: SquareStockCommand): Promise<SquareStockResult> {
  const scope = { tenantId: context.tenantId, storeId: context.store.id };
  if (command.action === "hold") {
    const listing = (await listMerchantDraftProducts(client, context)).find(item => item.id === command.productId && item.market === "GB");
    const variant = listing?.variants?.find(item => item.sku === command.sku);
    if (!variant) return { state: "unavailable" };
    return holdPreviewStock(client, scope, { reference: command.reference, productId: command.productId, sku: command.sku, market: "GB" }, variant.stock);
  }
  if (command.action === "find-expired") {
    const stock = await readStock(client, scope, false);
    const key = stockKey({ market: "GB", productId: command.productId, sku: command.sku });
    const now = Date.now();
    const hold = stock.holds.find(row => row.square && row.expiresAt <= now && stockKey(row) === key);
    return hold?.square ? { state: "expired", reference: hold.reference, square: hold.square } : { state: "unavailable" };
  }
  const stock = await readStock(client, scope, true);
  const hold = stock.holds.find(item => item.reference === command.reference && item.market === "GB");
  if (!hold) return { state: command.action === "release" ? "saved" : "unavailable" };
  const sameLink = hold.square?.orderId === command.square.orderId && hold.square.linkId === command.square.linkId;
  if (command.action === "attach") {
    if (hold.expiresAt <= Date.now() || (hold.square && !sameLink) ||
        (command.quote && command.quote.manualVariant.sku !== hold.sku)) return { state: "unavailable" };
    hold.square = command.square;
    if (command.quote && !hold.squareQuote) hold.squareQuote = command.quote;
  } else {
    if (!sameLink) return { state: "unavailable" };
    if (hold.expiresAt <= Date.now()) await recordExpiredPreviewStockRelease(client, scope, hold, "cancelled", context.membershipId);
    stock.holds = stock.holds.filter(item => item.reference !== command.reference);
  }
  await saveStock(client, scope, stock);
  return { state: "saved" };
}
