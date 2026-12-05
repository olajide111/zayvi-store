import type { Metadata } from "next";
import { saveShipment } from "./actions";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import styles from "../../../platform.module.css";

export const metadata: Metadata = { title: "Seller orders | Zayvi", robots: { index: false } };

const label = (value: string) => value.replaceAll("_", " ");
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const shipmentFeedback = new Map([
  ["dispatched", "Dispatch recorded."],
  ["delivered", "Delivery recorded."],
  ["invalid", "Enter a carrier or delivery method and a tracking or handover reference."],
  ["unavailable", "This shipment could not be updated. Check its current status and try again."],
]);

export default async function SellerOrders({ searchParams }: { searchParams: Promise<{ shipment?: string | string[] }> }) {
  const { shipment } = await searchParams;
  const feedback = typeof shipment === "string" ? shipmentFeedback.get(shipment) : undefined;
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const orders = await session.runtime.readOrders(session.token).catch(() => null);

  return (
    <main className={styles.innerPage}>
      <Link className={styles.textLink} href="/platform/app/workspace">Back to seller workspace</Link>
      <h1>Orders<span>.</span></h1>
      <p className={styles.lead}>Track payment, dispatch and returns for orders placed with your store. Open shipment tracking to record dispatch or delivery when an order is ready.</p>
      <p>Private checkout tests are shown in <Link className={styles.textLink} href="/platform/app/workspace/payments">Payments</Link>.</p>
      {feedback && <p role="status">{feedback}</p>}
      {orders === null ? (
        <p role="status">Orders are temporarily unavailable. Reload this page to try again.</p>
      ) : orders.length === 0 ? (
        <section className={styles.workspaceStatus} aria-label="Order status"><p>No orders for this store yet.</p></section>
      ) : (
        <section className={styles.workspaceStatus} aria-labelledby="seller-orders-list">
          <h2 id="seller-orders-list">Recent orders</h2>
          <ul className={styles.workspaceSteps}>
            {orders.map((order) => (
              <li className={styles.workspaceStep} key={order.orderNumber}>
                <div><h3>{order.orderNumber}</h3>{order.preview && <span>Preview</span>}</div>
                <p>{order.market} · <time dateTime={order.createdAt}>{date.format(new Date(order.createdAt))}</time></p>
                <p>{new Intl.NumberFormat(order.market === "NG" ? "en-NG" : "en-GB", { style: "currency", currency: order.currency }).format(Number(order.total))}</p>
                <dl className={styles.onboardingSummary}>
                  <div><dt>Order</dt><dd>{label(order.orderStatus)}</dd></div>
                  <div><dt>Payment</dt><dd>{label(order.paymentStatus)}</dd></div>
                  <div><dt>Fulfilment</dt><dd>{label(order.fulfilmentStatus)}</dd></div>
                  <div><dt>Open returns</dt><dd>{order.openReturns}</dd></div>
                </dl>
                <details>
                  <summary>Shipment tracking {order.shipments?.length ? `(${order.shipments.length})` : null}</summary>
                  {order.shipments === null ? (
                    <p>Shipment tracking is temporarily unavailable.</p>
                  ) : order.shipments.length === 0 ? (
                    <p>No dispatch recorded yet.</p>
                  ) : (
                    <ul>
                      {order.shipments.map((shipment, index) => (
                        <li key={index}>
                          <strong>{shipment.productName} × {shipment.quantity}</strong>
                          <dl className={styles.onboardingSummary}>
                            <div><dt>Status</dt><dd>{label(shipment.status)}</dd></div>
                            {shipment.carrier && <div><dt>Carrier</dt><dd>{shipment.carrier}</dd></div>}
                            <div><dt>Tracking or handover reference</dt><dd>{shipment.trackingNumber ?? "Pending"}</dd></div>
                            {shipment.dispatchedAt && <div><dt>Dispatched</dt><dd><time dateTime={shipment.dispatchedAt}>{date.format(new Date(shipment.dispatchedAt))}</time></dd></div>}
                            {shipment.deliveredAt && <div><dt>Delivered</dt><dd><time dateTime={shipment.deliveredAt}>{date.format(new Date(shipment.deliveredAt))}</time></dd></div>}
                          </dl>
                          {shipment.nextAction && (
                            <form action={saveShipment}>
                              <input type="hidden" name="orderId" value={shipment.orderId} />
                              <input type="hidden" name="allocationId" value={shipment.allocationId} />
                              <input type="hidden" name="action" value={shipment.nextAction} />
                              {shipment.nextAction === "dispatch" && (
                                <>
                                  <label>Carrier or delivery method <input name="carrier" maxLength={120} required /></label>
                                  <label>Tracking or handover reference <input name="trackingNumber" maxLength={180} required /></label>
                                </>
                              )}
                              <button className={styles.primary} type="submit">{shipment.nextAction === "dispatch" ? "Record dispatch" : "Confirm delivery"}</button>
                            </form>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
                <details>
                  <summary>Recent returns and refunds</summary>
                  {order.returns === null ? (
                    <p>Return details are temporarily unavailable.</p>
                  ) : order.returns.length === 0 ? (
                    <p>No returns recorded for this order.</p>
                  ) : (
                    <ul>
                      {order.returns.map((entry) => (
                        <li key={entry.reference}>
                          <strong>{entry.reference}</strong>
                          <dl className={styles.onboardingSummary}>
                            <div><dt>Return</dt><dd>{label(entry.status)}</dd></div>
                            <div><dt>Refund</dt><dd>{entry.refundStatus === "pending_provider" ? "Awaiting payment provider" : label(entry.refundStatus)}</dd></div>
                            <div><dt>Requested</dt><dd><time dateTime={entry.requestedAt}>{date.format(new Date(entry.requestedAt))}</time></dd></div>
                          </dl>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
