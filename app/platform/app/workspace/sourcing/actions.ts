"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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
  const saved = command ? await session.runtime.sourcing.write(session.token, command).catch(() => false) : false;
  revalidatePath("/platform/app/workspace/sourcing");
  if (saved && command?.action === "accept") {
    revalidatePath("/platform/app/workspace/catalogue");
    redirect("/platform/app/workspace/catalogue?saved=1");
  }
  redirect("/platform/app/workspace/sourcing?result=" + (saved ? "saved" : "unavailable"));
}
