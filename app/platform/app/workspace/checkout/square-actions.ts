"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createSquareSandboxLink, issueSquareCheckout, readSquareQuote, squareCheckoutCookie, squareCheckoutMaxAge } from "@/lib/merchant-square-preview";
import { getMerchantPreviewSession } from "../../merchant-session";

export async function startSquareSandbox() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  let url: string;
  try {
    const quote = await readSquareQuote(session, session.token);
    if (!quote) throw new Error("UK delivery and a GBP product are required.");
    const checkout = await createSquareSandboxLink(quote);
    (await cookies()).set(squareCheckoutCookie, issueSquareCheckout(checkout.orderId, quote.total, session.token), {
      httpOnly: true, secure: true, sameSite: "lax",
      path: "/platform/app/workspace/checkout", maxAge: squareCheckoutMaxAge,
    });
    url = checkout.url;
  } catch {
    redirect("/platform/app/workspace/checkout?squareError=1");
  }
  redirect(url);
}
