import Link from "next/link";
import type { MerchantOrderSummary } from "@/lib/merchant-orders";
import styles from "./workspace.module.css";

export default function StoreOperations({ orders, market }: { orders: MerchantOrderSummary[] | null; market: MerchantOrderSummary["market"] }) {
  const customerOrders = orders?.filter(order => !order.preview);
  const shipmentDetailsAvailable = customerOrders?.every(order => order.shipments !== null);
  const readyToDispatch = customerOrders?.filter(order => order.shipments?.some(shipment => shipment.nextAction === "dispatch")).length;
  const returns = customerOrders?.reduce((total, order) => total + order.openReturns, 0);

  return (
    <section className={styles.section} aria-labelledby="store-operations">
      <div className={styles.progress}><h2 id="store-operations">Store activity</h2></div>
      <div className={styles.cardGrid}>
        <article className={styles.card}>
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
          <Link href="/platform/app/workspace/orders" className={styles.secondaryButton}>Open orders</Link>
        </article>
        <article className={styles.card}>
          <h3>Payment activity</h3>
          {market === "GB" ? (
            <>
              <p>Review Square Sandbox payments in your test orders.</p>
              <Link href="/platform/app/workspace/orders?view=test" className={styles.secondaryButton}>View test orders</Link>
            </>
          ) : (
            <>
              <p>Review recorded Kredal Pay test results for Nigeria.</p>
              <Link href="/platform/app/workspace/payments#test-checkout" className={styles.secondaryButton}>View test payments</Link>
            </>
          )}
        </article>
        <article className={styles.card}>
          <h3>Supplier sourcing</h3>
          <p>Request products, review supplier offers and move accepted items into your catalogue.</p>
          <Link href="/platform/app/workspace/sourcing" className={styles.secondaryButton}>Open sourcing</Link>
        </article>
      </div>
    </section>
  );
}
