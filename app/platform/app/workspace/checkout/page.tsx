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
import StoreCheckout from "./StoreCheckout";
import MerchantPayments from "../payments/MerchantPayments";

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
      ? await verifySquareCheckout((await cookies()).get(squareCheckoutCookie)?.value, session.token, orderId, { allowMissingOrderId: true }).catch(() => "unavailable")
      : null;
    const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
    return (
      <StoreCheckout market="GB" session={session}>
        <section className={styles.onboardingChecklist}>
          <h2>UK test checkout</h2>
          <p>Square sandbox · No real money moves.</p>
          {sample && <p>Sample product and delivery. This test does not use your live catalogue or change your selling market.</p>}
          {squareReturned !== "1" && (quote ? (
            <ul>
              <li><strong>{quote.product}</strong><p>{money.format(quote.price / 100)}</p></li>
              <li><strong>Delivery to {quote.area}</strong><p>{money.format(quote.shipping / 100)}</p></li>
              <li><strong>Total</strong><p>{money.format(quote.total / 100)}</p></li>
            </ul>
          ) : <p>A UK product and <Link href="/platform/app/workspace/delivery?market=GB">UK delivery settings</Link> are needed to show the order total. <Link href="/platform/app/workspace/preview?market=GB">Choose a UK product</Link>.</p>)}
          {squareReturned === "1" ? (
            <div role="status">
              <p>{result === "paid" ? "Square test payment verified." :
                result === "pending" ? "Square has not confirmed payment yet. Refresh this page to check again." :
                "Zayvi could not verify this test payment. Check the Square sandbox dashboard."}</p>
              <Link className={styles.textLink} href="/platform/app/workspace/preview?market=GB">Return to store preview</Link>
            </div>
          ) : !squareSandboxConfigured() ? <p>Square card testing is unavailable in this deployment.</p> : quote && (
            <form action={startSquareSandbox.bind(null, randomUUID(), squareQuoteFingerprint(quote), sample, productId ?? undefined)}>
              <button className={styles.primary}>Pay by card with Square</button>
            </form>
          )}
          {squareError === "quote" && <p role="alert">The order changed. Review the current total before paying.</p>}
          {squareError === "1" && <p role="alert">Square checkout could not open. Try again shortly.</p>}
        </section>
      </StoreCheckout>
    );
  }
  if (selectedProduct !== undefined && (market !== "NG" || !productId)) return (
    <StoreCheckout market={market === "GB" ? "GB" : "NG"} session={session}>
      <p role="status">This product selection is unavailable for test checkout.</p>
    </StoreCheckout>
  );
  return (
    <StoreCheckout market="NG" session={session}>
      <MerchantPayments testOrder={testOrder} productId={productId ?? undefined} shopper />
    </StoreCheckout>
  );
}
