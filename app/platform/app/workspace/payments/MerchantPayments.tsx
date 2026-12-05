import { getKredalStoreConnection } from "@/lib/kredal-pay";
import { kredalSellerBinding } from "@/lib/kredal-seller-binding";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import ConnectionForm from "./ConnectionForm";
import TestCheckoutForm from "./TestCheckoutForm";
import styles from "../../../platform.module.css";

const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" });
const formatAmount = (minor: number) => naira.format(minor / 100);
const nigeriaPreviewHref = "/platform/app/workspace/preview?market=NG";
const testPaymentStatus = {
  pending: "Awaiting test payment",
  paid: "Test payment verified",
  failed: "Test payment failed",
  cancelled: "Test payment cancelled",
  expired: "Test payment expired",
  refunded: "Test payment refunded",
  partially_refunded: "Test payment partially refunded",
};

export default async function MerchantPayments({ testOrder, productId, shopper = false }: { testOrder?: string | string[]; productId?: string; shopper?: boolean }) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");
  const enabled = process.env.KREDAL_MODE === "test" && Boolean(process.env.KREDAL_PLATFORM_KEY);
  const setup = enabled ? await session.runtime.kredal.read(session.token).catch(() => null) : null;
  const connection = setup?.connection;
  const binding = connection && connection.status !== "revoked"
    ? kredalSellerBinding(await getKredalStoreConnection(connection.id).catch(() => null), connection.id, store)
    : null;
  const canReplace = binding === "different_store" || binding === "different_payee" || binding === "revoked";
  const checkout = setup?.ready && binding === "active"
    ? await session.runtime.checkout.read(session.token, productId).catch(() => null)
    : null;
  const order = checkout?.order;
  const quote = order?.quote ?? checkout?.quote;
  const payment = order?.payment;
  const differentSelection = Boolean(order && productId && order.productId !== productId);
  const replacementQuote = differentSelection ? checkout?.quote : null;
  const currentCheckoutHref = order?.productId
    ? `/platform/app/workspace/checkout?market=NG&product=${encodeURIComponent(order.productId)}`
    : "/platform/app/workspace/checkout?market=NG";
  const verifyOnReturn = Boolean(order && testOrder === order.reference && payment?.status === "pending");
  const status = { pending: "Awaiting approval", active: "Connected in test mode", revoked: "Connection revoked" };

  return (
    <div className={styles.innerPage}>
      <Link href={shopper ? nigeriaPreviewHref : "/platform/app/workspace"} className={styles.textLink}>
        {shopper ? "Back to shop" : `Back to ${store.name}`}
      </Link>
      <h1>{shopper ? "Checkout" : "Payments"}<span>.</span></h1>
      {shopper && <Link className={styles.textLink} href="/platform/app/workspace/checkout?market=GB">Test UK checkout · GBP</Link>}
      <div className={shopper ? styles.merchantCheckout : styles.onboardingGrid}>
        {!shopper && <section className={styles.onboardingForm} aria-labelledby="kredal-pay">
          <h2 id="kredal-pay">Kredal Pay</h2>
          <p>Nigeria · NGN · Test mode</p>
          {!setup ? <p role="status">Kredal Pay test setup is unavailable in this Preview.</p> : !setup.ready ? (
            <>
              <p>Save your product and Nigeria delivery settings first.</p>
              <Link href="/platform/app/workspace/delivery?market=NG" className={styles.textLink}>Open delivery settings</Link>
            </>
          ) : connection ? (
            <>
              <p role="status"><strong>{canReplace || binding === "unconfirmed" ? "Payee verification required" : status[connection.status]}</strong></p>
              {connection.status === "pending" && !canReplace && connection.approvalUrl && (
                <a href={connection.approvalUrl} target="_blank" rel="noreferrer" className={styles.textLink}>Approve in Kredal Pay (opens in a new tab)</a>
              )}
              {connection.status === "pending" && !canReplace && <p>After approval in Kredal Pay, return here and check the connection status.</p>}
              {connection.status === "revoked" ? (
                <ConnectionForm key="reconnect" intent="connect" />
              ) : canReplace ? (
                <><p>Replace this connection and approve the Kredal business for {store.name}.</p>
                  <ConnectionForm key="replace" intent="disconnect" /></>
              ) : connection.status === "pending" ? <ConnectionForm key="refresh" intent="refresh" /> : binding !== "active" ? <p>We couldn’t confirm the payee. Reload Payments to check again.</p> : null}
            </>
          ) : <ConnectionForm key="connect" intent="connect" />}
        </section>}
        <section id="test-checkout" className={styles.onboardingChecklist} aria-labelledby="test-checkout-heading">
          <h2 id="test-checkout-heading">{shopper ? "Order summary" : "Test checkout"}</h2>
          {shopper && !quote ? (
            <><p>{binding && binding !== "active" ? "Confirm the payee in Payments before opening checkout." : "Test checkout needs a Nigeria catalogue product, saved delivery settings and a confirmed Kredal Pay connection."}</p>
              <Link className={styles.textLink} href="/platform/app/workspace/payments">Open payment setup</Link></>
          ) : !setup ? (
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
              <p>Nigeria · NGN · Test mode. No real money moves.</p>
              {differentSelection && (
                <p role="status">
                  This summary is for the current test order. {payment && payment.status !== "pending"
                    ? replacementQuote ? "Review the selected product below before starting a new test." : "The selected product is unavailable for a new test."
                    : "Finish the current test before switching products."}
                </p>
              )}
              <ul>
                <li><strong>{quote.product}</strong><p>{formatAmount(quote.priceMinor)}</p></li>
                <li><strong>Delivery to {quote.area}</strong><p>{formatAmount(quote.deliveryMinor)}</p></li>
                <li><strong>Test order total</strong><p>{formatAmount(quote.priceMinor + quote.deliveryMinor)}</p></li>
              </ul>
              {order && <details><summary>Order reference</summary><p>{order.reference}</p></details>}
              {payment ? (
                <>
                  <p role="status"><strong>{testPaymentStatus[payment.status]}</strong></p>
                  {payment.status === "pending" && payment.checkoutUrl && (
                    <>
                      <a className={styles.primary} href={payment.checkoutUrl}>
                        Resume Kredal test checkout
                      </a>
                      <p>Complete the simulation in Kredal Pay. If the result stays pending after you return, select Check payment status.</p>
                    </>
                  )}
                  {payment.status === "paid" && (
                    <div className={styles.actions}>
                      <Link className={styles.primary} href={nigeriaPreviewHref}>Return to {store.name}</Link>
                      {shopper && <Link className={styles.textLink} href="/platform/app/workspace/payments#test-checkout">View test payment in Payments</Link>}
                    </div>
                  )}
                  {payment.status === "pending" ? (
                    <TestCheckoutForm intent="verify" previousReference={payment.reference} verifyOnReturn={verifyOnReturn} secondary={Boolean(payment.checkoutUrl)} />
                  ) : (!differentSelection || replacementQuote) && (
                    <details className={styles.testCheckoutActions}>
                      <summary>Test order options</summary>
                      {replacementQuote && <p>{replacementQuote.product} · Test total {formatAmount(replacementQuote.priceMinor + replacementQuote.deliveryMinor)}</p>}
                      <TestCheckoutForm key={payment.reference} intent="restart" productId={productId} previousReference={payment.reference} secondary={payment.status === "paid"} />
                    </details>
                  )}
                </>
              ) : differentSelection ? (
                <Link className={styles.primary} href={currentCheckoutHref}>Open current test order</Link>
              ) : shopper ? (
                <><h3>Payment</h3><p>Continue to Kredal’s hosted checkout to see the available payment methods.</p>
                  <TestCheckoutForm key={productId ?? "start"} intent="start" productId={productId} /></>
              ) : <Link className={styles.primary} href={currentCheckoutHref}>Open test checkout</Link>}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
