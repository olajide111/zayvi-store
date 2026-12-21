"use server";

import { refresh, revalidatePath } from "next/cache";
import { getKredalStoreConnection } from "@/lib/kredal-pay";
import { kredalSellerBinding } from "@/lib/kredal-seller-binding";
import { isOnMerchantSalesChannel, parseMerchantCheckoutProduct } from "@/lib/merchant-first-product";
import { parseMerchantVariantSku } from "@/lib/merchant-variants";
import { closeUnpaidSquareHold } from "@/lib/merchant-square-preview";
import { isOlaCollectionStore } from "@/lib/ola-collection-designs";
import { getMerchantPreviewSession } from "../../merchant-session";
import { verifyKredalTestPayment } from "../payments/verify-test-payment";

export async function checkExpiredPreviewHold(market: string, productId: string, variantSku: string): Promise<string> {
  if ((market !== "GB" && market !== "NG") || !parseMerchantCheckoutProduct(productId) || !parseMerchantVariantSku(variantSku)) {
    return "Choose a saved size before checking its hold.";
  }
  const session = await getMerchantPreviewSession();
  if (!session?.token) return "Sign in to Ola Preview again before checking this hold.";
  const { runtime, token } = session;
  return reconcileExpiredPreviewHold(runtime, token, market, productId, variantSku);
}

export async function checkBuyerPreviewAvailability(market: string, productId: string, variantSku: string) {
  if ((market !== "GB" && market !== "NG") || !parseMerchantCheckoutProduct(productId) || !parseMerchantVariantSku(variantSku)) {
    return "Choose a size in Buyer Preview before checking availability.";
  }
  const session = await getMerchantPreviewSession();
  if (!session?.token) return "Sign in to Ola Preview again to check availability.";
  const { runtime, token } = session;

  async function readStock() {
    const products = await runtime.firstProduct.list(token);
    const product = products?.find(item => item.id === productId && item.market === market && isOnMerchantSalesChannel(item.salesChannel, "storefront"));
    const variant = product?.variants?.find(item => item.sku === variantSku);
    return variant && product?.previewStockTotals?.[variant.sku];
  }

  try {
    const store = await runtime.readStore(token);
    if (!store || !isOlaCollectionStore(store)) return "This availability check is available in Ola Buyer Preview.";
    let stock = await readStock();
    if (stock?.expiredHold) {
      await reconcileExpiredPreviewHold(runtime, token, market, productId, variantSku);
      stock = await readStock();
    }
    if (!stock) return "This size is unavailable in Buyer Preview.";
    if (stock.available > 0) return "This size is available again. Select it to add it to your bag.";
    if (stock.held > 0) return "This size is still held in a test checkout. Check again shortly.";
    return "This size is sold out in Buyer Preview.";
  } catch {
    return "Availability could not be checked. Try again shortly.";
  } finally {
    refresh();
  }
}

async function reconcileExpiredPreviewHold(
  runtime: NonNullable<Awaited<ReturnType<typeof getMerchantPreviewSession>>>["runtime"],
  token: string, market: "GB" | "NG", productId: string, variantSku: string,
) {
  try {
    if (market === "GB") {
      const hold = await runtime.squareStock(token, { action: "find-expired", productId, sku: variantSku });
      if (hold.state !== "expired") return "There is no expired Square test checkout for this size.";
      if (!await closeUnpaidSquareHold(hold.square, true)) return "Square could not confirm that the checkout was closed and unpaid.";
      const released = await runtime.squareStock(token, { action: "release", reference: hold.reference, square: hold.square });
      if (released.state !== "saved") return "The Square hold changed while it was being checked. Refresh the stock and try again.";
    } else {
      if (process.env.KREDAL_MODE !== "test" || !process.env.KREDAL_PLATFORM_KEY) return "Kredal test mode is unavailable.";
      const { order } = await runtime.checkout.read(token);
      if (order?.productId !== productId || order.quote.variant?.sku.toLowerCase() !== variantSku.toLowerCase() ||
          !order.stockHeldUntil || order.stockHeldUntil > Date.now() || order.payment?.status !== "pending") {
        return "There is no matching expired Kredal payment to check for this size.";
      }
      const [store, setup] = await Promise.all([runtime.readStore(token), runtime.kredal.read(token)]);
      const connection = setup.connection;
      if (!setup.ready || connection?.status !== "active" || connection.id !== order.connectionId ||
          kredalSellerBinding(await getKredalStoreConnection(connection.id), connection.id, store) !== "active") {
        return "Confirm the Kredal payee in Payments before checking this hold.";
      }
      const verified = await verifyKredalTestPayment(order);
      if (!verified || verified.status === "pending") return "Kredal has yet to confirm the payment result.";
      const saved = await runtime.checkout.save(token, verified);
      if (!saved.order || !["cancelled", "expired", "failed"].includes(saved.order.payment?.status ?? "")) {
        return "Kredal’s verified payment status is shown in Test Orders. This check did not release the hold.";
      }
    }
    return "The provider confirmed the checkout ended unpaid. One test hold was released.";
  } catch {
    return "The test hold could not be verified. Check again shortly.";
  } finally {
    revalidatePath("/platform/app/workspace/catalogue");
    revalidatePath("/platform/app/workspace/preview");
    revalidatePath("/platform/app/workspace/preview/collections/[slug]", "page");
    revalidatePath("/platform/app/workspace/checkout");
    revalidatePath("/platform/app/workspace/payments");
    revalidatePath("/platform/app/workspace/orders");
  }
}
