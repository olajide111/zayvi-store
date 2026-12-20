"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSquareSandboxLink, issueSquareCheckout, readHammySquareQuote, readOlaMarketplaceSquareQuote, readSquareQuote, readSquareSampleQuote, squareCheckoutCookie, squareCheckoutMaxAge, squareQuoteFingerprint } from "@/lib/merchant-square-preview";
import { parseMerchantVariantSku } from "@/lib/merchant-variants";
import { parseHammySquareVariant, parseMerchantCheckoutProduct } from "@/lib/merchant-square-quote";
import { merchantWorkspaceSignIn } from "@/lib/merchant-workspace-resume";
import { getMerchantPreviewSession } from "../../merchant-session";

export async function startSquareSandbox(attemptId: string, reviewedQuote: string, sample: boolean, productId?: string, variantSku?: string, marketplace = false, hammy = false) {
  const params = new URLSearchParams();
  if (sample || productId !== undefined) params.set("market", "GB");
  if (productId && parseMerchantCheckoutProduct(productId)) params.set("product", productId);
  if (marketplace) params.set("channel", "marketplace");
  if (hammy) params.set("hammy", "1");
  if (hammy ? parseHammySquareVariant(variantSku) : parseMerchantVariantSku(variantSku)) params.set("variant", variantSku!);
  const destination = "/platform/app/workspace/checkout" + (params.size ? "?" + params : "");
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect(merchantWorkspaceSignIn(destination));

  const checkoutPath = destination + (params.size ? "&" : "?");
  if (!/^[0-9a-f-]{36}$/.test(attemptId)) redirect(checkoutPath + "squareError=1");

  let url: string | undefined;
  try {
    const quote = marketplace
      ? !sample && productId && !hammy ? await readOlaMarketplaceSquareQuote(session, session.token, productId, variantSku) : null
      : hammy
      ? !sample && productId ? await readHammySquareQuote(session, session.token, productId, variantSku) : null
      : sample ? await readSquareSampleQuote(session, session.token) : await readSquareQuote(session, session.token, productId, variantSku);
    if (!quote) throw new Error("UK delivery and a GBP product are required.");
    if (squareQuoteFingerprint(quote) === reviewedQuote) {
      const checkout = await createSquareSandboxLink(quote, attemptId, sample === true);
      (await cookies()).set(squareCheckoutCookie, issueSquareCheckout(checkout.orderId, quote.total, session.token, sample ? undefined : quote), {
        httpOnly: true, secure: true, sameSite: "lax",
        path: "/platform/app/workspace/checkout", maxAge: squareCheckoutMaxAge,
      });
      url = checkout.url;
    }
  } catch {
    redirect(checkoutPath + "squareError=1");
  }
  redirect(url ?? checkoutPath + "squareError=quote");
}
