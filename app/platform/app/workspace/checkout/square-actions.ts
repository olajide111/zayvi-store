"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { closeUnpaidSquareHold, createSquareSandboxLink, issueSquareCheckout, readHammySquareQuote, readOlaMarketplaceSquareQuote, readSquareQuote, readSquareSampleQuote, squareCheckoutCookie, squareCheckoutMaxAge, squareQuoteFingerprint } from "@/lib/merchant-square-preview";
import type { SquareStockCommand } from "@/lib/merchant-preview-stock";
import { parseMerchantVariantSku } from "@/lib/merchant-variants";
import { parseHammySquareVariant, parseMerchantCheckoutProduct } from "@/lib/merchant-square-quote";
import { merchantWorkspaceSignIn } from "@/lib/merchant-workspace-resume";
import { merchantCheckoutPreviewReturn } from "@/lib/merchant-storefront-design";
import { getMerchantPreviewSession } from "../../merchant-session";

export async function startSquareSandbox(attemptId: string, reviewedQuote: string, sample: boolean, productId?: string, variantSku?: string, marketplace = false, hammy = false, fromPreview?: string) {
  const params = new URLSearchParams();
  if (sample || productId !== undefined) params.set("market", "GB");
  if (productId && parseMerchantCheckoutProduct(productId)) params.set("product", productId);
  if (marketplace) params.set("channel", "marketplace");
  if (hammy) params.set("hammy", "1");
  if (hammy ? parseHammySquareVariant(variantSku) : parseMerchantVariantSku(variantSku)) params.set("variant", variantSku!);
  const destination = "/platform/app/workspace/checkout" + (params.size ? "?" + params : "");
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect(merchantWorkspaceSignIn(destination));

  const previewReturn = !sample && !marketplace && productId ? merchantCheckoutPreviewReturn(fromPreview, "GB") : undefined;
  const checkoutPath = previewReturn ? `${destination}&fromPreview=${encodeURIComponent(previewReturn)}&` : destination + (params.size ? "&" : "?");
  if (!/^[0-9a-f-]{36}$/.test(attemptId)) redirect(checkoutPath + "squareError=1");

  let url: string | undefined;
  let failure = "quote";
  try {
    const quote = marketplace
      ? !sample && productId && !hammy ? await readOlaMarketplaceSquareQuote(session, session.token, productId, variantSku) : null
      : hammy
      ? !sample && productId ? await readHammySquareQuote(session, session.token, productId, variantSku) : null
      : sample ? await readSquareSampleQuote(session, session.token) : await readSquareQuote(session, session.token, productId, variantSku);
    if (!quote) throw new Error("UK delivery and a GBP product are required.");
    if (squareQuoteFingerprint(quote) === reviewedQuote) {
      const command: SquareStockCommand | null = productId && quote.manualVariant
        ? { action: "hold", reference: attemptId, productId, sku: quote.manualVariant.sku } : null;
      let stock = command ? await session.runtime.squareStock(session.token, command) : null;
      if (command && stock?.state === "blocked" && stock.existing &&
          await closeUnpaidSquareHold(stock.existing.square, stock.existing.canExpire)) {
        const existing = stock.existing;
        const released = await session.runtime.squareStock(session.token, { action: "release", reference: existing.reference, square: existing.square });
        if (released.state === "saved") stock = await session.runtime.squareStock(session.token, command);
      }
      if (command && stock?.state !== "held") {
        failure = stock?.state === "blocked" ? "held" : "soldout";
      } else {
        const snapshot = command ? { ...quote, stockAttempt: attemptId } : quote;
        const checkout = await createSquareSandboxLink(snapshot, attemptId, sample === true);
        if (command) {
          if (!checkout.linkId) throw new Error("Missing Square payment link.");
          const square = { orderId: checkout.orderId, linkId: checkout.linkId };
          const attached = await session.runtime.squareStock(session.token, {
            action: "attach", reference: attemptId, square,
            quote: quote.manualVariant && { productName: quote.product, priceMinor: quote.price,
              deliveryMinor: quote.shipping, manualVariant: quote.manualVariant },
          });
          if (attached.state !== "saved") {
            await closeUnpaidSquareHold(square, true).catch(() => false);
            throw new Error("The stock hold expired before the link could open.");
          }
        }
        (await cookies()).set(squareCheckoutCookie, issueSquareCheckout(checkout.orderId, quote.total, session.token, sample ? undefined : snapshot), {
          httpOnly: true, secure: true, sameSite: "lax",
          path: "/platform/app/workspace/checkout", maxAge: squareCheckoutMaxAge,
        });
        url = checkout.url;
      }
    }
  } catch {
    redirect(checkoutPath + "squareError=1");
  }
  redirect(url ?? checkoutPath + "squareError=" + failure);
}
