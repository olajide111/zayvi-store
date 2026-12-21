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
import { parseMerchantCheckoutProduct } from "@/lib/merchant-first-product";
import { closeUnpaidSquareHold } from "@/lib/merchant-square-preview";
import { parseTestCheckoutOrder } from "@/lib/merchant-test-checkout";
import { verifyKredalTestPayment } from "@/app/platform/app/workspace/payments/verify-test-payment";

export const runtime = "nodejs";
export const maxDuration = 60;

type Sweep = ReturnType<typeof createRemotePreviewStockSweep>;

async function run(sweep: Sweep) {
  const response = await sweep({ action: "list" }) as { square?: unknown[]; kredal?: unknown; unopenedReleased?: boolean;
    seller?: { id: string; name: string } };
  if (!Array.isArray(response?.square) || response.square.length > 4 || !response.seller ||
      !parseMerchantCheckoutProduct(response.seller.id) || typeof response.seller.name !== "string") throw new Error("Invalid sweep reply.");
  const seller = response.seller;
  const order = parseTestCheckoutOrder(response.kredal);
  const tasks = squareSandboxConfigured() ? response.square.map(async entry => {
    const { reference, square } = entry as { reference?: unknown; square?: unknown };
    const parsedReference = parseMerchantCheckoutProduct(reference);
    const ids = parseSquareStockIds(square);
    return Boolean(parsedReference && ids && await closeUnpaidSquareHold(ids, true) &&
      await sweep({ action: "release-square", reference: parsedReference, square: ids }) === true);
  }) : [];
  if (order && process.env.KREDAL_MODE === "test" && process.env.KREDAL_PLATFORM_KEY) tasks.push((async () => {
    const connection = await getKredalStoreConnection(order.connectionId);
    if (kredalSellerBinding(connection, order.connectionId, seller) !== "active") return false;
    const payment = await verifyKredalTestPayment(order);
    return Boolean(payment && parsePreviewStockReleaseReason(payment.status) &&
      await sweep({ action: "release-kredal", payment }) === true);
  })());
  const results = await Promise.allSettled(tasks);
  if (tasks.length || response.unopenedReleased) console.info("ola_preview_stock_sweep", {
    checked: tasks.length, released: results.filter(result => result.status === "fulfilled" && result.value).length,
    errors: results.filter(result => result.status === "rejected").length,
    ...(response.unopenedReleased ? { unopenedReleased: 1 } : {}),
  });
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
  after(() => run(sweep).catch(() => console.error("ola_preview_stock_sweep_unavailable")));
  return new Response(null, { status: 202 });
}
