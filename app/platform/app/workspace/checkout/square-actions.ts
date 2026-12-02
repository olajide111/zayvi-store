"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSquareSandboxLink, issueSquareCheckout, readSquareQuote, readSquareSampleQuote, squareCheckoutCookie, squareCheckoutMaxAge, squareQuoteFingerprint } from "@/lib/merchant-square-preview";
import { getMerchantPreviewSession } from "../../merchant-session";

export async function startSquareSandbox(attemptId: string, reviewedQuote: string, sample: boolean) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const checkoutPath = sample === true ? "/platform/app/workspace/checkout?market=GB&" : "/platform/app/workspace/checkout?";
  if (!/^[0-9a-f-]{36}$/.test(attemptId)) redirect(checkoutPath + "squareError=1");

  let url: string | undefined;
  try {
    const quote = await (sample === true ? readSquareSampleQuote : readSquareQuote)(session, session.token);
    if (!quote) throw new Error("UK delivery and a GBP product are required.");
    if (squareQuoteFingerprint(quote) === reviewedQuote) {
      const checkout = await createSquareSandboxLink(quote, attemptId, sample === true);
      (await cookies()).set(squareCheckoutCookie, issueSquareCheckout(checkout.orderId, quote.total, session.token), {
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
