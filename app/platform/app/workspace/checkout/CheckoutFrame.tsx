import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, CircleCheck, LockKeyhole, ShieldCheck } from "lucide-react";
import ZayviWordmark from "@/components/ZayviWordmark";
import styles from "./checkout.module.css";

export function CheckoutVerified({ children }: { children: ReactNode }) {
  return <p className={styles.verified} role="status"><CircleCheck size={16} aria-hidden="true" />{children}</p>;
}

export function CheckoutTotals({ product, delivery, subtotal, shipping, total }: {
  product: string; delivery: string; subtotal: string; shipping: string; total: string;
}) {
  return (
    <dl className={styles.totals}>
      <div><dt>{product}</dt><dd>{subtotal}</dd></div>
      <div><dt>Delivery to {delivery}</dt><dd>{shipping}</dd></div>
      <div><dt>Total</dt><dd>{total}</dd></div>
    </dl>
  );
}

export default function CheckoutFrame({ market, provider, summary, children }: {
  market: "GB" | "NG"; provider: string; summary?: ReactNode; children: ReactNode;
}) {
  const backHref = `/platform/app/workspace/preview?market=${market}`;

  return (
    <div className={styles.surface} data-merchant-checkout>
      <div className={styles.page}>
        <div className={styles.masthead}>
          <Link href="/platform/app/workspace" aria-label="Zayvi merchant overview">
            <ZayviWordmark className={styles.logo} />
          </Link>
          <Link href={backHref}><ArrowLeft size={16} aria-hidden="true" /> Back to shop</Link>
        </div>
        <div className={styles.heading}>
          <h1>Checkout</h1>
          <p>{market === "GB" ? "United Kingdom · GBP" : "Nigeria · NGN"}{market === "NG" && <span className={styles.nigeriaFlag} aria-hidden="true" />}</p>
        </div>
        <div className={styles.banner}>
          <LockKeyhole size={18} aria-hidden="true" />
          <p><strong>Test checkout</strong> · {provider}. No real money moves.</p>
        </div>
        <div className={styles.grid}>
          <section className={styles.card} aria-labelledby="checkout-payment-title">
            <h2 id="checkout-payment-title">Payment <ShieldCheck size={19} aria-hidden="true" /></h2>
            {children}
          </section>
          <section className={styles.card} aria-labelledby="checkout-summary-title">
            <h2 id="checkout-summary-title">Order summary</h2>
            {summary ?? <p>Order details will appear here once a product and delivery quote are available.</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
