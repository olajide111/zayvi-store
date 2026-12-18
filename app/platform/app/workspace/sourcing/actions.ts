"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { managedSourcingMethod, sourcingMethodLabels } from "@/lib/sourcing-methods";
import { parseSellerSourceCommand, sourceMoney } from "@/lib/merchant-sourcing";
import { getMerchantPreviewSession } from "../../merchant-session";

export async function updateSellerSourcing(form: FormData) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const method = managedSourcingMethod(form.get("method"));
  const details = form.get("details");
  const command = parseSellerSourceCommand({
    action: form.get("intent"), id: form.get("request"), product: form.get("product"),
    details: method && typeof details === "string" ? `${sourcingMethodLabels[method]} requested. ${details}` : details, market: form.get("market"),
    budgetMinor: sourceMoney(form.get("budget")), price: form.get("price"),
  });
  const path = "/platform/app/workspace/sourcing";
  if (command?.action === "request" && command.market === "NG") {
    const store = await session.runtime.readStore(session.token).catch(() => null);
    if (!store || isHammyMerchantStore(store)) redirect(`${path}?result=unavailable#request-product`);
  }
  const saved = command ? await session.runtime.sourcing.write(session.token, command).catch(() => false) : false;
  revalidatePath(path);
  if (saved && command?.action === "accept") {
    revalidatePath("/platform/app/workspace/catalogue");
    redirect("/platform/app/workspace/catalogue?saved=1");
  }
  const query = new URLSearchParams({ result: saved ? "saved" : "unavailable" });
  if (command?.action === "request") query.set("market", command.market);
  if (method) query.set("method", method);
  redirect(`${path}?${query}`);
}
