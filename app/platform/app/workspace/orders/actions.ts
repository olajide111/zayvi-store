"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseShipmentUpdate } from "@/lib/merchant-orders";
import { getMerchantPreviewSession } from "../../merchant-session";

const path = "/platform/app/workspace/orders";

export async function saveShipment(form: FormData) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const update = parseShipmentUpdate({
    orderId: form.get("orderId"),
    allocationId: form.get("allocationId"),
    action: form.get("action"),
    carrier: form.get("carrier"),
    trackingNumber: form.get("trackingNumber"),
  });
  if (!update) redirect(`${path}?shipment=invalid`);

  try {
    await session.runtime.updateShipment(session.token, update);
  } catch {
    redirect(`${path}?shipment=unavailable`);
  }

  revalidatePath(path);
  redirect(`${path}?shipment=${update.action === "dispatch" ? "dispatched" : "delivered"}`);
}
