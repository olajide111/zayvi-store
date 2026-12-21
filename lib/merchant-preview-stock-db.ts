import { listMerchantDraftProducts } from "./merchant-first-product-db";
import { previewStockHoldMs, type PreviewStockHold, type SquareStockCommand, type SquareStockResult } from "./merchant-preview-stock";
import type { StoreRequestContext } from "./store-access";
import type { StoreDatabaseClient } from "./store-database";

type StockScope = { tenantId: string; storeId: string };
type Stock = { holds: PreviewStockHold[]; used: Record<string, number>; sales: Record<string, string> };

async function lockStock(client: StoreDatabaseClient, { tenantId, storeId }: StockScope): Promise<Stock> {
  const { rows: [row] } = await client.query(`
    SELECT setup_profile->'merchantPreviewStock' AS stock
    FROM public.stores WHERE tenant_id=$1 AND id=$2
    FOR NO KEY UPDATE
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
  return { holds: stock.holds, used: stock.used, sales: stock.sales ?? {} };
}

async function saveStock(client: StoreDatabaseClient, scope: StockScope, stock: Stock) {
  await client.query(`
    UPDATE public.stores SET setup_profile=jsonb_set(setup_profile,'{merchantPreviewStock}',$3::jsonb)
    WHERE tenant_id=$1 AND id=$2
  `, [scope.tenantId, scope.storeId, JSON.stringify(stock)]);
}

function stockKey({ market, productId, sku }: Pick<PreviewStockHold, "market" | "productId" | "sku">) {
  return `${market}:${productId}:${sku.toLowerCase()}`;
}

export async function holdPreviewStock(client: StoreDatabaseClient, scope: StockScope,
  selection: Omit<PreviewStockHold, "expiresAt" | "square">, onHand: number, now = Date.now()): Promise<SquareStockResult> {
  const stock = await lockStock(client, scope);
  const current = stock.holds.find(hold => hold.reference === selection.reference);
  const key = stockKey(selection);
  if (current) {
    return stockKey(current) === key && current.expiresAt > now
      ? { state: "held", expiresAt: current.expiresAt } : { state: "unavailable" };
  }

  // A Square link cannot be opened before it is attached. Every attached link
  // stays reserved until Square confirms cancellation, even past its deadline.
  stock.holds = stock.holds.filter(hold => hold.market !== "GB" || hold.square || hold.expiresAt > now);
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
  expected: { market: "NG" } | { market: "GB"; orderId: string; productId: string; sku: string }, paidOrder?: string) {
  const stock = await lockStock(client, scope);
  const hold = stock.holds.find(item => item.reference === reference);
  if (!hold || hold.market !== expected.market) return false;
  if (expected.market === "GB" && (hold.square?.orderId !== expected.orderId ||
      hold.productId !== expected.productId || hold.sku !== expected.sku)) return false;
  if (paidOrder) {
    if (Object.hasOwn(stock.sales, paidOrder)) return false;
    const key = stockKey(hold);
    stock.used[key] = (stock.used[key] ?? 0) + 1;
    stock.sales[paidOrder] = key;
  }
  stock.holds = stock.holds.filter(item => item.reference !== reference);
  await saveStock(client, scope, stock);
  return true;
}

export async function restockPreviewSale(client: StoreDatabaseClient, scope: StockScope, orderReference: string) {
  const stock = await lockStock(client, scope);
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
  const stock = await lockStock(client, scope);
  const hold = stock.holds.find(item => item.reference === command.reference && item.market === "GB");
  if (!hold) return { state: command.action === "release" ? "saved" : "unavailable" };
  const sameLink = hold.square?.orderId === command.square.orderId && hold.square.linkId === command.square.linkId;
  if (command.action === "attach") {
    if (hold.expiresAt <= Date.now() || (hold.square && !sameLink)) return { state: "unavailable" };
    hold.square = command.square;
  } else {
    if (!sameLink) return { state: "unavailable" };
    stock.holds = stock.holds.filter(item => item.reference !== command.reference);
  }
  await saveStock(client, scope, stock);
  return { state: "saved" };
}
