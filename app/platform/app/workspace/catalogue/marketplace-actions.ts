"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import { isOlaMarketplaceStore, sellerMarketplaceCommand } from "@/lib/marketplace-review";

export async function updateMarketplaceSubmission(form: FormData) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const command = sellerMarketplaceCommand({
    action: form.get("reviewAction"), id: form.get("draftId"), revision: form.get("revision") || null,
  });
  const store = await session.runtime.readStore(session.token).catch(() => null);
  const saved = command && isOlaMarketplaceStore(store?.name) &&
    await session.runtime.firstProduct.marketplaceWrite(session.token, command).catch(() => false);
  revalidatePath("/marketplace");
  revalidatePath("/admin/staff/marketplace");
  const path = "/platform/app/workspace/catalogue";
  revalidatePath(path);
  const query = new URLSearchParams({ listing: saved ? "saved" : "failed", ...(command && { draft: command.id }) });
  redirect(`${path}?${query}`);
}
