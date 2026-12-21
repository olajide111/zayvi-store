"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { confirmMerchantTestRefund } from "@/lib/merchant-test-refund-provider";
import { merchantOrderHref, merchantOrderReference, testOrderTrackingHref } from "@/lib/merchant-order-links";
import { testOrderReference, testReturnStep } from "@/lib/merchant-test-return";
import { parseShipmentUpdate, parseSupplierPurchase } from "@/lib/merchant-orders";
import { getMerchantPreviewSession } from "../../merchant-session";

const path = "/platform/app/workspace/orders";

export async function saveSupplierPurchase(form: FormData) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const purchase = parseSupplierPurchase({ itemId: form.get("itemId"), reference: form.get("reference") });
  if (!purchase) redirect(`${path}?purchase=invalid`);

  try {
    await session.runtime.recordSupplierPurchase(session.token, purchase);
  } catch {
    redirect(`${path}?purchase=unavailable`);
  }

  revalidatePath(path);
  redirect(`${path}?purchase=recorded`);
}

export async function saveShipment(form: FormData) {
  return recordShipment(form, path);
}

export async function updateOrderShipment(reference: string, form: FormData) {
  if (!merchantOrderReference(reference)) redirect(path);
  return recordShipment(form, merchantOrderHref(reference), reference);
}

async function recordShipment(form: FormData, destination: string, reference?: string) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const update = parseShipmentUpdate({
    orderId: form.get("orderId"),
    allocationId: form.get("allocationId"),
    action: form.get("action"),
    carrier: form.get("carrier"),
    trackingNumber: form.get("trackingNumber"),
  });
  if (!update) redirect(`${destination}?shipment=invalid`);

  try {
    if (reference) {
      const [order] = await session.runtime.readOrders(session.token, reference);
      if (!order?.shipments?.some(shipment => shipment.orderId === update.orderId &&
        shipment.allocationId === update.allocationId && shipment.nextAction === update.action)) throw new Error("Shipment changed.");
    }
    await session.runtime.updateShipment(session.token, update);
  } catch {
    redirect(`${destination}?shipment=unavailable`);
  }

  revalidatePath(path);
  revalidatePath(destination);
  redirect(`${destination}?shipment=${update.action === "dispatch" ? "dispatched" : "delivered"}`);
}

export async function advanceTestReturn(reference: string, surface: "list" | "detail" | "buyer", form: FormData) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const action = form.get("step");
  if (!testOrderReference(reference) || (!testReturnStep(action) && action !== "restock") ||
    (surface === "buyer" && action !== "request") || (action === "restock" && surface !== "detail")) redirect(path + "?view=test");
  const destination = surface === "buyer" ? testOrderTrackingHref(reference) ?? path : surface === "detail"
    ? merchantOrderHref(reference) : path + "?view=test&q=" + encodeURIComponent(reference);
  let result = "saved";
  try {
    if (action === "refund") {
      const [target, store] = await Promise.all([
        session.runtime.updateTestReturn(session.token, { reference, action: "read-refund" }),
        session.runtime.readStore(session.token),
      ]);
      if (target === true || target.reference !== reference) throw new Error("Test refund target is unavailable.");
      const evidence = await confirmMerchantTestRefund(target, store);
      if (!evidence) {
        result = "pending";
      } else {
        await session.runtime.updateTestReturn(session.token, { reference, action: "record-refund", ...evidence });
      }
    } else {
      await session.runtime.updateTestReturn(session.token, { reference, action });
    }
  } catch {
    console.warn("merchant_preview_return_unconfirmed", { step: action });
    result = "unavailable";
  }
  revalidatePath(path);
  revalidatePath("/platform/app/workspace/payments");
  revalidatePath(merchantOrderHref(reference));
  const tracking = testOrderTrackingHref(reference);
  if (tracking) revalidatePath(tracking);
  redirect(destination + (surface === "list" ? "&" : "?") + "testReturn=" + result);
}
