import { testOrderTrackingHref } from "@/lib/merchant-order-links";
import { getKredalStoreConnection } from "@/lib/kredal-pay";
import { kredalSellerBinding } from "@/lib/kredal-seller-binding";
import { storeMayUseConnection } from "@/lib/store-payment-scope";
import Link from "next/link";
import { ArrowRight, CreditCard, FlaskConical } from "lucide-react";
import MarketPicker from "@/components/MarketPicker";
import { parseDeliveryMarket } from "@/lib/merchant-delivery";
import { isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { squareSandboxConfigured } from "@/lib/merchant-preview-connection";
import checkoutStyles from "../checkout/checkout.module.css";
import { redirect } from "next/navigation";
import { getMerchantPreviewSession } from "../../merchant-session";
import ConnectionForm from "./ConnectionForm";
import TestCheckoutForm from "./TestCheckoutForm";
import CheckoutFrame, { CheckoutIssue, CheckoutTotals, CheckoutVerified } from "../checkout/CheckoutFrame";
import styles from "../../../platform.module.css";
import workspace from "../workspace.module.css";
import selling from "../selling.module.css";

const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN" });
const formatAmount = (minor: number) => naira.format(minor / 100);
const paymentsPath = "/platform/app/workspace/payments";
const testOrdersPath = "/platform/app/workspace/orders?view=test";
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

export default async function MerchantPayments({ testOrder, productId, variantSku, shopper = false, marketplace = false, requestedMarket, previewReturn }: {
  testOrder?: string | string[];
  productId?: string;
  variantSku?: string;
  shopper?: boolean;
  marketplace?: boolean;
  requestedMarket?: string | string[];
  previewReturn?: string;
}) {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");
  const isHammy = isHammyMerchantStore(store);
  const market = shopper ? "NG" : isHammy ? "GB" : parseDeliveryMarket(requestedMarket) ?? "NG";
  const markets = isHammy ? ["GB"] as const : ["GB", "NG"] as const;
  const header = (
    <header className={selling.heading}>
      <div><h1>Payments</h1><p>Review the payment provider and run a test checkout for your selling market.</p></div>
      <MarketPicker action={paymentsPath} market={market} markets={markets} label="Payment market" />
    </header>
  );

  if (market === "GB") {
    const squareReady = squareSandboxConfigured();
    return (
      <div className={styles.innerPage}>
        {header}
        <div className={selling.grid}>
          <section className={`${styles.onboardingForm} ${selling.panel}`} aria-labelledby="square-pay">
            <div className={selling.panelHeading}>
              <span className={selling.panelIcon}><CreditCard size={21} aria-hidden="true" /></span>
              <div><h2 id="square-pay">Square Sandbox</h2><p>United Kingdom · GBP · Test mode</p></div>
            </div>
            <p><strong className={workspace.statusBadge} data-status={squareReady ? "ready" : "attention"}>
              {squareReady ? "Sandbox available for sample checkout" : "Sandbox unavailable"}
            </strong></p>
            <p>Use the sample checkout to test card payments. To test a real catalogue item, start in Buyer preview.</p>
            <Link className={styles.textLink} href="/platform/app/workspace/delivery?market=GB">Review UK delivery</Link>
          </section>
          <section id="test-checkout" className={`${styles.onboardingForm} ${selling.panel}`} aria-labelledby="square-test-checkout">
            <div className={selling.panelHeading}>
              <span className={selling.panelIcon}><FlaskConical size={21} aria-hidden="true" /></span>
              <h2 id="square-test-checkout">Test checkout</h2>
            </div>
            {squareReady && <Link className={`${styles.primary} ${selling.panelAction}`} href="/platform/app/workspace/checkout?market=GB">
              Open sample checkout <ArrowRight size={16} aria-hidden="true" />
            </Link>}
            <Link className={`${styles.onboardingSecondary} ${selling.panelAction}`} href="/platform/app/workspace/preview?market=GB&shop=collections">Open UK buyer preview</Link>
            <Link className={styles.textLink} href={testOrdersPath}>View test orders</Link>
          </section>
        </div>
      </div>
    );
  }

  const enabled = process.env.KREDAL_MODE === "test" && Boolean(process.env.KREDAL_PLATFORM_KEY) &&
    (!marketplace || storeMayUseConnection("ola", "kredal"));
  const setup = enabled ? await session.runtime.kredal.read(session.token).catch(() => null) : null;
  const connection = setup?.connection;
  const binding = connection && connection.status !== "revoked"
    ? kredalSellerBinding(await getKredalStoreConnection(connection.id).catch(() => null), connection.id, store)
    : null;
  const connected = connection?.status === "active" && binding === "active";
  const revoked = connection?.status === "revoked" || binding === "revoked";
  const canReplace = binding === "different_store" || binding === "different_payee" || binding === "revoked";
  const canRecheck = !connected && !revoked && binding !== "different_store";
  const checkout = setup?.ready && connected
    ? await session.runtime.checkout.read(session.token, productId, variantSku, marketplace).catch(() => null)
    : null;
  const order = checkout?.order;
  const payment = order?.payment;
  const canRetry = payment?.status === "expired" || payment?.status === "failed" || payment?.status === "cancelled";
  const differentProductOrSize = Boolean(order && productId &&
    (order.productId !== productId || order.quote.variant?.sku !== variantSku));
  const isPaymentReturn = Boolean(order && !differentProductOrSize && testOrder === order.reference);
  const differentSelection = differentProductOrSize || Boolean(order && productId && !isPaymentReturn &&
    Boolean(order.marketplace) !== marketplace);
  const replaceCompleted = Boolean(shopper && differentSelection && payment && payment.status !== "pending");
  const quote = replaceCompleted ? checkout?.quote : order?.quote ?? checkout?.quote;
  const replacementQuote = differentSelection ? checkout?.quote : null;
  const currentCheckoutHref = order?.productId
    ? `/platform/app/workspace/checkout?market=NG&product=${encodeURIComponent(order.productId)}${order.quote.variant ? `&variant=${encodeURIComponent(order.quote.variant.sku)}` : ""}${order.marketplace ? "&channel=marketplace" : ""}`
    : "/platform/app/workspace/checkout?market=NG";
  const verifyOnReturn = isPaymentReturn && payment?.status === "pending";
  const connectionStatus = connected ? "Connected in test mode"
    : revoked ? "Connection revoked"
    : binding === "pending" ? "Awaiting approval in Kredal Pay"
    : binding === "active" ? "Approved in Kredal Pay"
    : "Payee verification required";

  const totals = quote && <CheckoutTotals product={[quote.product, quote.variant?.size].filter(Boolean).join(" · ")} sku={quote.variant?.sku} delivery={quote.area}
    subtotal={formatAmount(quote.priceMinor)} shipping={formatAmount(quote.deliveryMinor)}
    total={formatAmount(quote.priceMinor + quote.deliveryMinor)} />;
  const paymentContent = <>
    {shopper && !quote ? (
      <CheckoutIssue title={binding && binding !== "active" ? "Confirm the payee first" : "Nigeria checkout setup is incomplete"}>
        <p>{binding && binding !== "active" ? "Confirm the store’s Kredal Pay payee in Payments before trying again." : "Choose a Nigeria product, set delivery and connect Kredal Pay in test mode."}</p>
        <div className={checkoutStyles.resultLinks}><Link className={checkoutStyles.secondaryAction} href={`${paymentsPath}?market=NG`}>Open payment setup</Link>
          <Link className={checkoutStyles.secondaryAction} href={previewReturn ?? nigeriaPreviewHref}>Choose a product</Link></div>
      </CheckoutIssue>
    ) : shopper && !isPaymentReturn && order?.stockHeldUntil && payment?.status === "pending" ? (
      <>
        <p role="status">This size is held by an open test checkout. Check the payment status to see if the stock has been released.</p>
        <TestCheckoutForm intent="verify" previousReference={payment.reference} verifyOnReturn />
      </>
    ) : replaceCompleted && payment ? (
      <>
        <p>Continue to Kredal Pay to test this selection.</p>
        {quote?.variant && <p>This checkout holds one unit of test stock for three minutes.</p>}
        <TestCheckoutForm key={payment.reference} intent="restart" productId={productId} variantSku={variantSku}
          previousReference={payment.reference} marketplace={marketplace} actionLabel="Start a new test checkout" />
      </>
    ) : !setup ? (
      <p role="status">Test checkout is currently unavailable.</p>
    ) : !setup.ready ? (
      <p>Save your product and Nigeria delivery settings to unlock test checkout.</p>
    ) : !connection ? (
      <p>Connect Kredal Pay to try a checkout for {store.name}.</p>
    ) : !connected ? (
      <p>Verify your Kredal Pay connection before starting a test checkout.</p>
    ) : !quote ? (
      <p role="status">Test checkout is currently unavailable. Reopen this page to try again.</p>
    ) : (
      <>
        {!shopper && <p>Nigeria · NGN · Test mode. No real money moves.</p>}
        {differentSelection && (
          <p role="status">
            This summary is for the current test order. {payment && payment.status !== "pending"
              ? replacementQuote ? "Review the selected product below before starting a new test." : "The selected product is unavailable for a new test."
              : "Finish the current test before switching products."}
          </p>
        )}
        {!shopper && totals}
        {order && <details><summary>Order reference</summary><p>{order.reference}</p></details>}
        {payment ? (
          <>
            {shopper && payment.status === "paid"
              ? <CheckoutVerified>{testPaymentStatus[payment.status]}</CheckoutVerified>
              : <p role="status"><strong>{testPaymentStatus[payment.status]}</strong></p>}
            {payment.status === "pending" && payment.checkoutUrl && (
              <>
                <a className={styles.primary} href={payment.checkoutUrl}>
                  Resume Kredal test checkout
                </a>
                <p>After you finish in Kredal Pay, or if the link has expired, check the payment status here.</p>
              </>
            )}
            {payment.status === "paid" && (
              <div className={shopper ? checkoutStyles.resultLinks : styles.actions}>
                <Link className={shopper ? checkoutStyles.primaryAction : styles.primary} href={marketplace ? "/marketplace?market=NG" : nigeriaPreviewHref}>
                  {marketplace ? "Return to Marketplace" : `Return to ${store.name}`}
                </Link>
                {shopper && order && (
                  <Link className={checkoutStyles.secondaryAction} href={testOrderTrackingHref(order.reference) ?? testOrdersPath}>
                    Track this test order <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}
            {payment.status === "pending" ? (
              <TestCheckoutForm intent="verify" previousReference={payment.reference} verifyOnReturn={verifyOnReturn} secondary={Boolean(payment.checkoutUrl)} />
            ) : (!differentSelection || replacementQuote) && (
              canRetry && !differentSelection ? (
                <TestCheckoutForm key={payment.reference} intent="restart" productId={productId} variantSku={variantSku} previousReference={payment.reference} marketplace={marketplace} actionLabel="Start a fresh test checkout" />
              ) : shopper && !isPaymentReturn && !differentSelection ? (
                <TestCheckoutForm key={payment.reference} intent="restart" productId={productId} variantSku={variantSku} previousReference={payment.reference} marketplace={marketplace} actionLabel="Start a new test checkout" />
              ) : <details className={styles.testCheckoutActions}>
                <summary>Test order options</summary>
                {replacementQuote && <p>{replacementQuote.product} · Test total {formatAmount(replacementQuote.priceMinor + replacementQuote.deliveryMinor)}</p>}
                <TestCheckoutForm key={payment.reference} intent="restart" productId={productId} variantSku={variantSku} previousReference={payment.reference} marketplace={marketplace} secondary={payment.status === "paid"} />
              </details>
            )}
          </>
        ) : differentSelection ? (
          <Link className={styles.primary} href={currentCheckoutHref}>Open current test order</Link>
        ) : shopper ? (
          <><p>Continue to Kredal Pay to choose a test payment method.</p>
            <TestCheckoutForm key={productId ?? "start"} intent="start" productId={productId} variantSku={variantSku} marketplace={marketplace} /></>
        ) : <Link className={styles.primary} href={currentCheckoutHref}>Open test checkout</Link>}
      </>
    )}
  </>;

  if (shopper) return <CheckoutFrame market="NG" provider="Kredal Pay" summary={totals} marketplace={marketplace} previewReturn={previewReturn}>{paymentContent}</CheckoutFrame>;

  return (
    <div className={styles.innerPage}>
      {header}
      <div className={selling.grid}>
        <section className={`${styles.onboardingForm} ${selling.panel}`} aria-labelledby="kredal-pay">
          <div className={selling.panelHeading}>
            <span className={selling.panelIcon}><CreditCard size={21} aria-hidden="true" /></span>
            <div><h2 id="kredal-pay">Kredal Pay</h2><p>Nigeria · NGN · Test mode</p></div>
          </div>
          {!setup ? <p role="status">Kredal Pay test setup is unavailable in this Preview.</p> : !setup.ready ? (
            <>
              <p>Save your product and Nigeria delivery settings first.</p>
              <Link href="/platform/app/workspace/delivery?market=NG" className={styles.textLink}>Open delivery settings</Link>
            </>
          ) : connection ? (
            <>
              <p role="status"><strong className={workspace.statusBadge} data-status={connected ? "ready" : "attention"}>
                {connectionStatus}
              </strong></p>
              {binding === "pending" && <p>In Kredal Pay, approve the test business named <strong>{store.name}</strong>, then check the connection status here.</p>}
              {binding === "pending" && connection.approvalUrl && (
                <a href={connection.approvalUrl} target="_blank" rel="noreferrer" className={styles.textLink}>Approve in Kredal Pay (opens in a new tab)</a>
              )}
              {binding === "active" && !connected && <p>Check the connection status to verify the payee and unlock test checkout.</p>}
              {binding === "different_payee" && <p>The approved Kredal business name must match <strong>{store.name}</strong>. If you approved the right test business, correct its name in Kredal and check again. If you chose a different business, replace the connection.</p>}
              {binding === "different_store" && <p>This connection is linked to a different Zayvi store. Replace it to start a new approval for <strong>{store.name}</strong>.</p>}
              {binding === "unconfirmed" && <p>We couldn’t verify the payee with Kredal. Check the connection status again shortly.</p>}
              {binding === "revoked" && <p>Kredal revoked this connection. Replace it to start a new approval.</p>}
              {canRecheck && <ConnectionForm key="refresh" intent="refresh" />}
              {canReplace && <ConnectionForm key="replace" intent="disconnect" />}
              {connection.status === "revoked" && <ConnectionForm key="reconnect" intent="connect" />}
            </>
          ) : <>
            <p>To connect Kredal Pay, use a Kredal test business named <strong>{store.name}</strong>.</p>
            <ConnectionForm key="connect" intent="connect" />
          </>}
        </section>
        <section id="test-checkout" className={`${styles.onboardingForm} ${selling.panel}`} aria-labelledby="test-checkout-heading">
          <div className={selling.panelHeading}>
            <span className={selling.panelIcon}><FlaskConical size={21} aria-hidden="true" /></span>
            <h2 id="test-checkout-heading">Test checkout</h2>
          </div>
          {paymentContent}
          <Link className={styles.textLink} href={testOrdersPath}>View test orders</Link>
        </section>
      </div>
    </div>
  );
}
