"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSquareSandboxLink, issueSquareCheckout, readSquareQuote, squareCheckoutCookie, squareCheckoutMaxAge, squareQuoteFingerprint } from "@/lib/merchant-square-preview";
import { getMerchantPreviewSession } from "../../merchant-session";

export async function startSquareSandbox(attemptId: string, reviewedQuote: string) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  if (!/^[0-9a-f-]{36}$/.test(attemptId)) redirect("/platform/app/workspace/checkout?squareError=1");

  let url: string | undefined;
  try {
    const quote = await readSquareQuote(session, session.token);
    if (!quote) throw new Error("UK delivery and a GBP product are required.");
    if (squareQuoteFingerprint(quote) === reviewedQuote) {
      const checkout = await createSquareSandboxLink(quote, attemptId);
      (await cookies()).set(squareCheckoutCookie, issueSquareCheckout(checkout.orderId, quote.total, session.token), {
        httpOnly: true, secure: true, sameSite: "lax",
        path: "/platform/app/workspace/checkout", maxAge: squareCheckoutMaxAge,
      });
      url = checkout.url;
    }
  } catch {
    redirect("/platform/app/workspace/checkout?squareError=1");
  }
  redirect(url ?? "/platform/app/workspace/checkout?squareError=quote");
}
