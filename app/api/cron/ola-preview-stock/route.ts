import { after } from "next/server";
import { verifyCronSecret } from "@/lib/discovery/cj-schedule";
import { getKredalStoreConnection } from "@/lib/kredal-pay";
import { kredalSellerBinding } from "@/lib/kredal-seller-binding";
import { createMerchantLambdaTransport } from "@/lib/merchant-lambda-transport";
import { isMerchantPreviewRequest, squareSandboxConfigured } from "@/lib/merchant-preview-connection";
import { merchantPreviewLambda } from "@/lib/merchant-preview-runtime-config";
import { parsePreviewStockReleaseReason } from "@/lib/merchant-preview-stock-history";
import { parseSquareStockIds } from "@/lib/merchant-preview-stock";
import { createRemotePreviewStockSweep } from "@/lib/merchant-preview-stock-sweep";
import type { PreviewStockRun } from "@/lib/merchant-preview-stock-status";
import { parseMerchantCheckoutProduct } from "@/lib/merchant-first-product";
import { reconcileSquareSandboxHold } from "@/lib/merchant-square-preview";
import { parseTestCheckoutOrder } from "@/lib/merchant-test-checkout";
import { verifyKredalTestPayment } from "@/app/platform/app/workspace/payments/verify-test-payment";

export const runtime = "nodejs";
export const maxDuration = 60;

type Sweep = ReturnType<typeof createRemotePreviewStockSweep>;
type Reconciled = "released" | "recorded" | null;

async function run(sweep: Sweep): Promise<Omit<PreviewStockRun, "startedAt">> {
  const response = await sweep({ action: "list" }) as { square?: unknown[]; kredal?: unknown; unopenedReleased?: boolean;
    seller?: { id: string; name: string } };
  if (!Array.isArray(response?.square) || response.square.length > 4 || !response.seller ||
      !parseMerchantCheckoutProduct(response.seller.id) || typeof response.seller.name !== "string") throw new Error("Invalid sweep reply.");
  const seller = response.seller;
  const order = parseTestCheckoutOrder(response.kredal);
  if (response.kredal != null && !order) throw new Error("Invalid Kredal sweep reply.");
  const tasks: Promise<Reconciled>[] = squareSandboxConfigured() ? response.square.map(async entry => {
    const { reference, square, amountMinor } = entry as { reference?: unknown; square?: unknown; amountMinor?: unknown };
    const parsedReference = parseMerchantCheckoutProduct(reference);
    const ids = parseSquareStockIds(square);
    if (!parsedReference || !ids || (amountMinor !== undefined &&
        (typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor) || amountMinor <= 0))) return null;
    const resolution = await reconcileSquareSandboxHold(ids, true, amountMinor);
    if (resolution?.state === "paid") {
      const saved = await sweep({ action: "record-square", reference: parsedReference, square: ids,
        paymentId: resolution.paymentId, amountMinor: resolution.amountMinor });
      return saved === true ? "recorded" : null;
    }
    return resolution?.state === "released" && await sweep({ action: "release-square", reference: parsedReference, square: ids }) === true
      ? "released" : null;
  }) : [];
  if (order && process.env.KREDAL_MODE === "test" && process.env.KREDAL_PLATFORM_KEY) tasks.push((async () => {
    const connection = await getKredalStoreConnection(order.connectionId);
    if (kredalSellerBinding(connection, order.connectionId, seller) !== "active") return null;
    const payment = await verifyKredalTestPayment(order);
    if (!payment) return null;
    if (payment.status === "paid") return await sweep({ action: "record-kredal", payment }) === true ? "recorded" : null;
    return parsePreviewStockReleaseReason(payment.status) && await sweep({ action: "release-kredal", payment }) === true ? "released" : null;
  })());
  const results = await Promise.allSettled(tasks);
  const unopened = response.unopenedReleased ? 1 : 0;
  const checked = response.square.length + (order ? 1 : 0) + unopened;
  const released = results.filter(result => result.status === "fulfilled" && result.value === "released").length + unopened;
  const recorded = results.filter(result => result.status === "fulfilled" && result.value === "recorded").length;
  const errors = results.filter(result => result.status === "rejected").length;
  const stats = { checked, released, recorded, unresolved: checked - released - recorded - errors, errors };
  if (checked) console.info("ola_preview_stock_sweep", { ...stats, ...(unopened && { unopenedReleased: unopened }) });
  return stats;
}

export function POST(request: Request) {
  if (!isMerchantPreviewRequest(request) || process.env.ZAYVI_MERCHANT_PREVIEW_ENABLED !== "true") return new Response(null, { status: 404 });
  const secret = process.env.ZAYVI_OLA_STOCK_SWEEP_SECRET;
  const subject = parseMerchantCheckoutProduct(process.env.ZAYVI_OLA_STOCK_OWNER_SUBJECT);
  const proof = process.env.ZAYVI_MERCHANT_PROOF_KEY;
  if (!secret || !subject || !proof || !/^[\da-f]{64}$/i.test(proof)) return new Response(null, { status: 503 });
  const supplied = request.headers.get("x-zayvi-stock-sweep");
  if (!supplied || !verifyCronSecret(`Bearer ${supplied}`, secret)) return new Response(null, { status: 401 });

  const sweep = createRemotePreviewStockSweep(Buffer.from(proof, "hex"), subject,
    createMerchantLambdaTransport({ ...merchantPreviewLambda, deployment: "preview" }));
  // EventBridge acknowledges quickly while provider verification completes in the same invocation.
  const startedAt = Date.now();
  after(async () => {
    const stats = await run(sweep).catch(() => {
      console.error("ola_preview_stock_sweep_unavailable");
      return { checked: 0, released: 0, recorded: 0, unresolved: 0, errors: 1 };
    });
    try {
      if (await sweep({ action: "report", run: { startedAt, ...stats } }) !== true) throw new Error();
    } catch {
      console.error("ola_preview_stock_sweep_status_unavailable");
    }
  });
  return new Response(null, { status: 202 });
}
