import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import ConnectionForm from "./ConnectionForm";
import TestCheckoutForm from "./TestCheckoutForm";
import styles from "../../../platform.module.css";

export const metadata: Metadata = { title: "Payments | Zayvi", robots: { index: false } };

const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" });
const formatAmount = (minor: number) => naira.format(minor / 100);
const testPaymentStatus = {
  pending: "Awaiting test payment",
  paid: "Test payment verified",
  failed: "Test payment failed",
  cancelled: "Test payment cancelled",
  expired: "Test payment expired",
  refunded: "Test payment refunded",
  partially_refunded: "Test payment partially refunded",
};

export default async function MerchantPaymentsPage({ searchParams }: { searchParams: Promise<{ testOrder?: string | string[] }> }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");
  const enabled = process.env.KREDAL_MODE === "test" && Boolean(process.env.KREDAL_PLATFORM_KEY);
  const setup = enabled ? await session.runtime.kredal.read(session.token).catch(() => null) : null;
  const connection = setup?.connection;
  const checkout = setup?.ready && connection?.status === "active"
    ? await session.runtime.checkout.read(session.token).catch(() => null)
    : null;
  const quote = checkout?.quote;
  const order = checkout?.order;
  const payment = order?.payment;
  const { testOrder } = await searchParams;
  const verifyOnReturn = Boolean(order && testOrder === order.reference && payment?.status === "pending");
  const status = { pending: "Awaiting approval", active: "Connected in test mode", revoked: "Connection revoked" };

  return (
    <div className={styles.innerPage}>
      <nav aria-label="Store setup" className={styles.actions}>
        <Link href="/platform/app/workspace" className={styles.textLink}>Back to {store.name}</Link>
        <Link href="/platform/app/workspace/preview" className={styles.textLink}>Return to store preview</Link>
      </nav>
      <h1>Payments<span>.</span></h1>
      <div className={styles.onboardingGrid}>
        <section className={styles.onboardingForm} aria-labelledby="kredal-pay">
          <h2 id="kredal-pay">Kredal Pay</h2>
          <p>Nigeria · NGN · Test mode</p>
          {!setup ? <p role="status">Kredal Pay test setup is unavailable in this Preview.</p> : !setup.ready ? (
            <>
              <p>Save your product and Nigeria delivery settings first.</p>
              <Link href="/platform/app/workspace/delivery" className={styles.textLink}>Open delivery settings</Link>
            </>
          ) : connection ? (
            <>
              <p role="status"><strong>{status[connection.status]}</strong></p>
              {connection.status === "pending" && connection.approvalUrl && (
                <a href={connection.approvalUrl} target="_blank" rel="noreferrer" className={styles.textLink}>Approve in Kredal Pay (opens in a new tab)</a>
              )}
              {connection.status === "pending" && <p>After approval in Kredal Pay, return here and check the connection status.</p>}
              {connection.status === "revoked" ? (
                <p>This connection can no longer be used for test payments.</p>
              ) : <ConnectionForm key="refresh" intent="refresh" />}
            </>
          ) : <ConnectionForm key="connect" intent="connect" />}
        </section>
        <section id="test-checkout" className={styles.onboardingChecklist} aria-labelledby="test-checkout-heading">
          <h2 id="test-checkout-heading">Test checkout</h2>
          {!setup ? (
            <p role="status">Test checkout is currently unavailable.</p>
          ) : !setup.ready ? (
            <p>Save your product and Nigeria delivery settings to unlock test checkout.</p>
          ) : !connection ? (
            <p>Connect Kredal Pay to try a checkout for {store.name}.</p>
          ) : connection.status === "pending" ? (
            <p>Approve your connection in Kredal Pay, then check its status here.</p>
          ) : connection.status === "revoked" ? (
            <p>Test checkout requires an active Kredal Pay connection.</p>
          ) : !quote ? (
            <p role="status">Test checkout is currently unavailable. Reopen this page to try again.</p>
          ) : (
            <>
              <p>Simulate an order using your saved product and delivery settings. No real money moves.</p>
              <ul>
                <li><strong>{quote.product}</strong><p>{formatAmount(quote.priceMinor)}</p></li>
                <li><strong>Delivery to {quote.area}</strong><p>{formatAmount(quote.deliveryMinor)}</p></li>
                <li><strong>Test order total</strong><p>{formatAmount(quote.priceMinor + quote.deliveryMinor)}</p></li>
              </ul>
              {order && <p>Test reference {order.reference}</p>}
              {payment ? (
                <>
                  <p role="status"><strong>{testPaymentStatus[payment.status]}</strong></p>
                  {payment.status === "pending" && payment.checkoutUrl && (
                    <>
                      <a className={styles.textLink} href={payment.checkoutUrl} target="_blank" rel="noreferrer">
                        Open Kredal test checkout (opens in a new tab)
                      </a>
                      <p>Complete the simulation in Kredal Pay. If you return to this tab, select Check payment status.</p>
                    </>
                  )}
                  {payment.status === "paid" && (
                    <>
                      <p>This test order is complete. Your store is still in setup.</p>
                      <div className={styles.actions}>
                        <Link className={styles.primary} href="/platform/app/workspace/preview">Preview {store.name}</Link>
                        <Link className={styles.textLink} href="/platform/app/workspace">Continue store setup</Link>
                      </div>
                    </>
                  )}
                  <div className={styles.testCheckoutActions}>
                    {payment.status !== "pending" && (
                      <TestCheckoutForm key={payment.reference} intent="restart" previousReference={payment.reference} />
                    )}
                    <TestCheckoutForm key="verify" intent="verify" verifyOnReturn={verifyOnReturn} secondary={payment.status !== "pending"} />
                  </div>
                </>
              ) : <TestCheckoutForm key="start" intent="start" />}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
