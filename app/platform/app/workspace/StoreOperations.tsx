import Link from "next/link";
import type { MerchantOrderSummary } from "@/lib/merchant-orders";
import styles from "../../platform.module.css";

export default function StoreOperations({ orders }: { orders: MerchantOrderSummary[] | null }) {
  const customerOrders = orders?.filter(order => !order.preview);
  const shipmentDetailsAvailable = customerOrders?.every(order => order.shipments !== null);
  const readyToDispatch = customerOrders?.filter(order => order.shipments?.some(shipment => shipment.nextAction === "dispatch")).length;
  const returns = customerOrders?.reduce((total, order) => total + order.openReturns, 0);

  return (
    <section className={styles.workspaceStatus} aria-labelledby="store-operations">
      <h2 id="store-operations">Run your store</h2>
      <div className={styles.workspaceSteps}>
        <article className={styles.workspaceStep}>
          <h3>Customer orders</h3>
          {customerOrders === undefined ? (
            <p role="status">Order activity is temporarily unavailable.</p>
          ) : customerOrders.length === 0 ? (
            <p>No customer orders in your recent activity yet.</p>
          ) : (
            <p>
              {shipmentDetailsAvailable ? `${readyToDispatch} ready to dispatch` : "Dispatch count unavailable"}
              {" · "}{returns} open {returns === 1 ? "return" : "returns"} across recent orders.
            </p>
          )}
          <Link href="/platform/app/workspace/orders" className={styles.textLink}>Open orders</Link>
        </article>
        <article className={styles.workspaceStep}>
          <h3>Payment tests</h3>
          <p>Check the result of your Nigeria test checkout and review the order total in NGN.</p>
          <Link href="/platform/app/workspace/payments#test-checkout" className={styles.textLink}>Open test payments</Link>
        </article>
      </div>
    </section>
  );
}
