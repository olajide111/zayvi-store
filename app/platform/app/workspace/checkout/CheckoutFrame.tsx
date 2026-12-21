import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, CircleCheck, FlaskConical } from "lucide-react";
import ZayviWordmark from "@/components/ZayviWordmark";
import styles from "./checkout.module.css";

export function CheckoutVerified({ children }: { children: ReactNode }) {
  return <p className={styles.verified} role="status"><CircleCheck size={16} aria-hidden="true" />{children}</p>;
}

export function CheckoutIssue({ title, children }: { title: string; children: ReactNode }) {
  return <div className={styles.issue} role="status"><h3>{title}</h3>{children}</div>;
}

export function CheckoutTotals({ product, delivery, subtotal, shipping, total, sku }: {
  product: string; delivery: string; subtotal: string; shipping: string; total: string; sku?: string;
}) {
  return (
    <div className={styles.orderSummary}>
      <p className={styles.orderProduct}>{product}</p>
      {sku && <p>SKU {sku}</p>}
      <dl className={styles.totals}>
        <div><dt>Subtotal</dt><dd>{subtotal}</dd></div>
        <div><dt>Delivery <small>{delivery}</small></dt><dd>{shipping}</dd></div>
        <div><dt>Test total</dt><dd>{total}</dd></div>
      </dl>
    </div>
  );
}

function CheckoutTop({ backHref, backLabel }: { backHref: string; backLabel: string }) {
  return <div className={styles.masthead}>
    <Link href="/platform/app/workspace" aria-label="Zayvi merchant overview"><ZayviWordmark className={styles.logo} /></Link>
    <Link href={backHref}><ArrowLeft size={16} aria-hidden />{backLabel}</Link>
  </div>;
}

export function CheckoutMarketChoice({ invalidProduct = false, market }: { invalidProduct?: boolean; market?: "GB" | "NG" }) {
  const backHref = "/platform/app/workspace#checkout-tests";
  return (
    <div className={styles.surface} data-merchant-checkout>
      <div className={styles.page}>
        <CheckoutTop backHref={backHref} backLabel="Checkout tests" />
        <div className={styles.heading}><h1>{invalidProduct ? "Choose a product to test" : "Choose a checkout market"}</h1>
          <p>{invalidProduct ? "Open an available product from your buyer preview." : "Confirm the country and currency before starting a test payment."}</p>
        </div>
        <nav className={styles.marketOptions} aria-label="Checkout markets">
          {(!market || market === "GB") && <Link className={styles.card} href={invalidProduct ? "/platform/app/workspace/preview?market=GB" : "/platform/app/workspace/checkout?market=GB"}>
            <h2>United Kingdom <ArrowUpRight size={16} aria-hidden /></h2><p>GBP · Square Sandbox</p>
          </Link>}
          {(!market || market === "NG") && <Link className={styles.card} href="/platform/app/workspace/preview?market=NG">
            <h2>Nigeria <ArrowUpRight size={16} aria-hidden /></h2><p>NGN · Kredal Pay test mode</p>
          </Link>}
        </nav>
      </div>
    </div>
  );
}

export default function CheckoutFrame({ market, provider, summary, sample = false, marketplace = false, previewReturn, children }: {
  market: "GB" | "NG"; provider: string; summary?: ReactNode; sample?: boolean; marketplace?: boolean; previewReturn?: string; children: ReactNode;
}) {
  return (
    <div className={styles.surface} data-merchant-checkout>
      <div className={styles.page}>
        <CheckoutTop backHref={marketplace ? `/marketplace?market=${market}` : sample ? "/platform/app/workspace?market=GB#checkout-tests" : previewReturn ?? `/platform/app/workspace/preview?market=${market}`}
          backLabel={marketplace ? "Back to Marketplace" : sample ? "Checkout tests" : "Back to shop"} />
        <div className={styles.heading}>
          <p className={styles.mode}><FlaskConical size={15} aria-hidden />{sample ? "Sample order" : "Preview order"}</p>
          <h1>Test checkout</h1>
          <p>{market === "GB" ? "United Kingdom · GBP" : "Nigeria · NGN"}</p>
        </div>
        <div className={styles.grid}>
          <section className={`${styles.card} ${styles.summaryCard}`} aria-labelledby="checkout-summary-title">
            <h2 id="checkout-summary-title">Order summary</h2>
            {summary ?? <p>The order total will appear when the product and delivery price are available.</p>}
          </section>
          <section className={`${styles.card} ${styles.paymentCard}`} aria-labelledby="checkout-payment-title">
            <header className={styles.paymentHeading}><h2 id="checkout-payment-title">Payment</h2><span>{provider}</span></header>
            <p className={styles.paymentNotice}>Test payment only. No real money moves.</p>
            {children}
          </section>
        </div>
      </div>
    </div>
  );
}
