import { notFound, redirect } from "next/navigation";
import { merchantOrderHref, merchantOrderReference, testOrderTrackingHref } from "@/lib/merchant-order-links";
import { merchantWorkspaceSignIn } from "@/lib/merchant-workspace-resume";
import { getMerchantPreviewSession } from "../../merchant-session";

export async function loadMerchantOrder(reference: string, buyerPreview = false) {
  if (!merchantOrderReference(reference)) notFound();
  const destination = buyerPreview ? testOrderTrackingHref(reference) : merchantOrderHref(reference);
  if (!destination) notFound();
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect(merchantWorkspaceSignIn(destination));
  const result = await session.runtime.readOrders(session.token, reference).catch(() => null);
  if (result === null) return null;
  const order = result.find(entry => entry.orderNumber === reference);
  if (!order || (buyerPreview && !order.preview)) notFound();
  return order;
}
