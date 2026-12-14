import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { parseMerchantCheckoutProduct } from "@/lib/merchant-square-quote";
import { cookies } from "next/headers";
import Link from "next/link";
import { readSquareQuote, readSquareSampleQuote, squareSandboxConfigured, squareCheckoutCookie, squareQuoteFingerprint, verifySquareCheckout } from "@/lib/merchant-square-preview";
import { getMerchantPreviewSession } from "../../merchant-session";
import { startSquareSandbox } from "./square-actions";
import styles from "../../../platform.module.css";
import MerchantPayments from "../payments/MerchantPayments";
import CheckoutFrame, { CheckoutTotals, CheckoutVerified } from "./CheckoutFrame";
import checkoutStyles from "./checkout.module.css";

export const metadata: Metadata = { title: "Checkout | Zayvi", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ product?: string | string[]; testOrder?: string | string[]; squareReturned?: string; squareError?: string; orderId?: string | string[]; market?: string | string[] }> }) {
  const { testOrder, squareReturned, squareError, orderId, market, product: selectedProduct } = await searchParams;
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  const sample = market === "GB" && selectedProduct === undefined;
  const productId = parseMerchantCheckoutProduct(selectedProduct);
  const firstProduct = market === undefined && selectedProduct === undefined
    ? await session.runtime.firstProduct.read(session.token).catch(() => null)
    : null;
  if (market === "GB" || firstProduct?.market === "GB") {
    const quote = await (sample
      ? readSquareSampleQuote(session, session.token)
      : selectedProduct === undefined || productId
        ? readSquareQuote(session, session.token, productId ?? undefined)
        : Promise.resolve(null)).catch(() => null);
    const result = squareReturned === "1"
      ? await verifySquareCheckout((await cookies()).get(squareCheckoutCookie)?.value, session.token, orderId, {
        // Square's hosted Sandbox panel can return without an order ID.
        allowMissingOrderId: true,
        recordPayment: productId ? (payment, savedQuote) => {
          if (!savedQuote || savedQuote.productId !== productId || savedQuote.total !== payment.amountMinor) return Promise.resolve(false);
          return session.runtime.recordSquareOrder(session.token!, {
            ...payment, storeId: savedQuote.storeId, productId, productName: savedQuote.product,
            priceMinor: savedQuote.price, deliveryMinor: savedQuote.shipping,
          });
        } : undefined,
      }).catch(() => "unavailable")
      : null;
    const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
    return (
      <CheckoutFrame market="GB" provider="Square Sandbox" summary={quote && (
        <CheckoutTotals product={quote.product} delivery={quote.area} subtotal={money.format(quote.price / 100)}
          shipping={money.format(quote.shipping / 100)} total={money.format(quote.total / 100)} />
      )}>
          {sample && <p>This sample order uses test products and delivery.</p>}
          {squareReturned === "1" ? (
            <div>
              {result === "paid" ? <CheckoutVerified>{productId ? "Square test payment verified and recorded in Test orders." : "Square test payment verified."}</CheckoutVerified> : <p role="status">{
                result === "paid_unrecorded" ? "Square confirmed the test payment. Refresh this page to retry recording it in Test orders." :
                result === "pending" ? "Square has not confirmed payment yet. Refresh this page to check again." :
                "Zayvi could not verify this test payment. Check the Square sandbox dashboard."}</p>}
              <div className={checkoutStyles.resultLinks}>
                {result === "paid" && productId && (
                  <Link className={checkoutStyles.primaryAction} href="/platform/app/workspace/orders?view=test">View test orders</Link>
                )}
                <Link className={checkoutStyles.secondaryAction} href="/platform/app/workspace/preview?market=GB&shop=collections">Continue browsing</Link>
              </div>
            </div>
          ) : !quote ? (
            <p>A UK product and <Link className={styles.textLink} href="/platform/app/workspace/delivery?market=GB">UK delivery settings</Link> are needed to show the order total.</p>
          ) : !squareSandboxConfigured() ? <p role="status">Square card testing is unavailable in this deployment.</p> : (
            <>
              <p>Continue to Square to enter your sandbox card details.</p>
              <form action={startSquareSandbox.bind(null, randomUUID(), squareQuoteFingerprint(quote), sample, productId ?? undefined)}>
                <button className={checkoutStyles.primaryAction}>Continue to Square</button>
              </form>
            </>
          )}
          {squareError === "quote" && <p role="alert">The order changed. Review the current total before paying.</p>}
          {squareError === "1" && <p role="alert">Square checkout could not open. Try again shortly.</p>}
      </CheckoutFrame>
    );
  }
  if (selectedProduct !== undefined && (market !== "NG" || !productId)) return (
    <CheckoutFrame market="NG" provider="Kredal Pay">
      <p role="status">This product selection is unavailable for test checkout.</p>
    </CheckoutFrame>
  );
  return <MerchantPayments testOrder={testOrder} productId={productId ?? undefined} shopper />;
}
