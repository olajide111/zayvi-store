import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { advanceTestReturn } from "../../workspace/orders/actions";
import { loadMerchantOrder } from "../../workspace/orders/order-session";
import OrderFacts from "../../workspace/orders/OrderFacts";
import OrderTimeline from "../../workspace/orders/OrderTimeline";
import styles from "../../workspace/orders/order-detail.module.css";

export const metadata: Metadata = { title: "Track a test order | Zayvi", robots: { index: false, follow: false } };

export default async function TestOrderTracking({ params, searchParams }: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ testReturn?: string }>;
}) {
  const { reference } = await params;
  const [order, feedback] = await Promise.all([loadMerchantOrder(reference, true), searchParams]);
  if (!order) return <div className={styles.surface}><h1>Test order temporarily unavailable</h1><p>Reload this page to try again.</p></div>;
  const canRequestReturn = order.testReturnAvailable && order.testReturn?.step === "deliver";
  return (
    <div className={styles.surface}>
      <Link href={`/platform/app/workspace/preview?market=${order.market}`}><ArrowLeft size={16} aria-hidden="true" /> Back to shop preview</Link>
      <header className={styles.header}>
        <h1>Track your test order</h1>
        <p className={styles.reference}>{reference}</p>
      </header>
      <p className={styles.notice}>Buyer preview. Delivery and return updates are simulated.</p>
      {feedback.testReturn === "unavailable" && <p className={styles.alert} role="alert">The test return could not be requested. Check the order status and try again.</p>}
      <div className={styles.grid}>
        <section className={styles.card}>
          <h2>Delivery and returns</h2>
          <OrderTimeline order={order} />
          {canRequestReturn && <form action={advanceTestReturn.bind(null, reference, "buyer")}>
            <button className={styles.button} name="step" value="request">Request a test return</button>
          </form>}
        </section>
        <section className={styles.card}>
          <h2>Order summary</h2>
          <OrderFacts order={order} />
        </section>
      </div>
    </div>
  );
}
