"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { readAdminStaffSession } from "@/lib/admin-staff";
import { getMerchantPreviewRuntime } from "@/lib/merchant-preview-runtime-config";
import { staffMarketplaceCommand } from "@/lib/marketplace-review";

export async function decideMarketplaceListing(form: FormData) {
  const staff = readAdminStaffSession(await cookies());
  const runtime = getMerchantPreviewRuntime();
  if (!runtime || staff?.role !== "owner") redirect("/admin/staff");
  const command = staffMarketplaceCommand({
    action: form.get("reviewAction"), id: form.get("draftId"), revision: form.get("revision"), note: form.get("note") ?? "",
  });
  const saved = command && command.action !== "list" &&
    await runtime.marketplace.decide(staff, command).catch(() => false);
  const path = "/admin/staff/marketplace";
  revalidatePath(path);
  revalidatePath("/marketplace");
  revalidatePath("/platform/app/workspace/catalogue");
  redirect(`${path}?result=${saved ? "saved" : "failed"}${command && command.action !== "list" ? "#listing-" + command.id : ""}`);
}
