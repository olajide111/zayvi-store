import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { merchantOrdersPath, testOrderTrackingHref } from "@/lib/merchant-order-links";
import { testReturnSteps, type TestReturnStep } from "@/lib/merchant-test-return";
import { advanceTestReturn, updateOrderShipment } from "../actions";
import { loadMerchantOrder } from "../order-session";
import OrderFacts from "../OrderFacts";
import OrderTimeline, { orderLabel } from "../OrderTimeline";
import styles from "../order-detail.module.css";

export const metadata: Metadata = { title: "Order details | Zayvi", robots: { index: false, follow: false } };

const actions: Record<TestReturnStep, string> = {
  dispatch: "Simulate dispatch", deliver: "Simulate delivery", request: "Request test return",
  approve: "Approve test return", receive: "Receive test return", refund: "Check or retry test refund",
};

export default async function MerchantOrderDetail({ params, searchParams }: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ testReturn?: string; shipment?: string }>;
}) {
  const { reference } = await params;
  const [order, feedback] = await Promise.all([loadMerchantOrder(reference), searchParams]);
  if (!order) return <div className={styles.surface}><h1>Order temporarily unavailable</h1><p>Reload this page to try again.</p><Link href={merchantOrdersPath}>Back to Orders</Link></div>;

  const track = order.preview ? testOrderTrackingHref(reference) : undefined;
  const active = order.testReturn?.step;
  const next = order.testReturnAvailable ? testReturnSteps[active ? testReturnSteps.indexOf(active) + 1 : 0] : undefined;
  const shipping = order.shipments?.find(shipment => shipment.nextAction);
  return (
    <div className={styles.surface}>
      <Link href={merchantOrdersPath + (order.preview ? "?view=test" : "")}><ArrowLeft size={16} aria-hidden="true" /> Back to {order.preview ? "test orders" : "Orders"}</Link>
      <header className={styles.header}>
        <h1>{order.preview ? "Test order" : "Order details"}</h1>
        <p className={styles.reference}>{reference}</p>
        {track && <div className={styles.actions}><Link href={track}>Open buyer tracking preview <ArrowUpRight size={16} aria-hidden="true" /></Link></div>}
      </header>
      {order.preview && <p className={styles.notice}>Preview order. Delivery and returns are simulated. Refunds use the payment provider’s test mode.</p>}
      {feedback.testReturn === "pending" && <p className={styles.alert} role="status">The payment provider is still confirming the refund. Check the same test refund again.</p>}
      {(feedback.testReturn === "unavailable" || feedback.shipment === "unavailable" || feedback.shipment === "invalid") &&
        <p className={styles.alert} role="alert">The update could not be confirmed. Review the current order and try again.</p>}
      {(feedback.shipment === "dispatched" || feedback.shipment === "delivered") &&
        <p className={styles.notice} role="status">{feedback.shipment === "dispatched" ? "Dispatch recorded." : "Delivery recorded."}</p>}
      <div className={styles.grid}>
        <div className={styles.stack}>
          <section className={styles.card}>
            <h2>Order timeline</h2>
            <OrderTimeline order={order} />
          </section>
          {Boolean(order.shipments?.length || order.returns?.length) && <section className={styles.card}>
            <h2>Shipments and returns</h2>
            <div className={styles.shipments}>
              {order.shipments?.map((shipment, index) => <div key={`${shipment.productName}:${index}`}>
                <strong>{shipment.productName} × {shipment.quantity}</strong>
                <p>{[orderLabel(shipment.status), shipment.carrier, shipment.trackingNumber].filter(Boolean).join(" · ")}</p>
              </div>)}
              {order.returns?.map(entry => <div key={entry.reference}>
                <strong>{entry.reference}</strong>
                <p>{orderLabel(entry.status)} · {orderLabel(entry.refundStatus)}</p>
              </div>)}
            </div>
          </section>}
        </div>
        <div className={styles.stack}>
          {(next || shipping || order.testRestockAvailable) && <section className={styles.card}>
            <h2>Next action</h2>
            {next && <form action={advanceTestReturn.bind(null, reference, "detail")}>
              <button className={styles.button} name="step" value={next}>{actions[next]}</button>
            </form>}
            {order.testRestockAvailable && <>
              <p>If the returned unit can be sold again, put it back in Buyer Preview stock.</p>
              <form action={advanceTestReturn.bind(null, reference, "detail")}>
                <button className={styles.button} name="step" value="restock">Restock one test unit</button>
              </form>
            </>}
            {shipping && <div className={styles.shipments}>
              <strong>{shipping.productName} × {shipping.quantity}</strong>
              <form action={updateOrderShipment.bind(null, reference)}>
                <input type="hidden" name="orderId" value={shipping.orderId} />
                <input type="hidden" name="allocationId" value={shipping.allocationId} />
                <input type="hidden" name="action" value={shipping.nextAction} />
                {shipping.nextAction === "dispatch" && <>
                  <label>Carrier or delivery method <input name="carrier" maxLength={120} required /></label>
                  <label>Tracking or handover reference <input name="trackingNumber" maxLength={180} required /></label>
                </>}
                <button className={styles.button}>{shipping.nextAction === "dispatch" ? "Record dispatch" : "Confirm delivery"}</button>
              </form>
            </div>}
          </section>}
          <section className={styles.card}>
            <h2>Summary</h2>
            <OrderFacts order={order} />
            {order.testReturn?.refundId && <p>Provider refund · {order.testReturn.refundId}</p>}
            {order.testReturn?.restockedAt && <p role="status">One unit returned to test stock.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
