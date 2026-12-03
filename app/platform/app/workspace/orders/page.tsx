import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import styles from "../../../platform.module.css";

export const metadata: Metadata = { title: "Seller orders | Zayvi", robots: { index: false } };

const label = (value: string) => value.replaceAll("_", " ");
const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export default async function SellerOrders() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const orders = await session.runtime.readOrders(session.token).catch(() => null);

  return (
    <main className={styles.innerPage}>
      <Link className={styles.textLink} href="/platform/app/workspace">Back to seller workspace</Link>
      <h1>Orders<span>.</span></h1>
      <p className={styles.lead}>View recent orders for your store, including payment, fulfilment and open returns.</p>
      <p>Private checkout tests are shown in <Link className={styles.textLink} href="/platform/app/workspace/payments">Payments</Link>.</p>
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
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
