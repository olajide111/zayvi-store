"use server";

import { redirect } from "next/navigation";
import { createSquareSandboxLink, readSquareQuote } from "@/lib/merchant-square-preview";
import { getMerchantPreviewSession } from "../../merchant-session";

export async function startSquareSandbox() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  let url: string;
  try {
    const quote = await readSquareQuote(session, session.token);
    if (!quote) throw new Error("UK delivery and a GBP product are required.");
    url = await createSquareSandboxLink(quote);
  } catch {
    redirect("/platform/app/workspace/checkout?squareError=1");
  }
  redirect(url);
}
