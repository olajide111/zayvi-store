import { testOrderTrackingHref } from "@/lib/merchant-order-links";
import { merchantSquareOrderIdentity } from "@/lib/merchant-square-order-reference";
import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isOnMerchantSalesChannel } from "@/lib/merchant-first-product";
import { parseMerchantVariantSku, selectMerchantVariant } from "@/lib/merchant-variants";
import { merchantCheckoutRoute } from "@/lib/merchant-checkout-route";
import { merchantCheckoutPreviewReturn } from "@/lib/merchant-storefront-design";
import { olaMarketplaceCheckoutHref, readOlaMarketplaceCheckoutListing } from "@/lib/marketplace";
import { merchantCheckoutDestination, merchantWorkspaceSignIn } from "@/lib/merchant-workspace-resume";
import { cookies } from "next/headers";
import Link from "next/link";
import { readHammySquareListing, readOlaMarketplaceSquareQuote, readSquareQuote, readSquareSampleQuote, squareSandboxConfigured, squareCheckoutCookie, squareQuoteFingerprint, verifySquareCheckout } from "@/lib/merchant-square-preview";
import { buildHammySquareQuote, hammySquareTestAddress, parseHammySquareVariant } from "@/lib/merchant-square-quote";
import { storeMayUseConnection } from "@/lib/store-payment-scope";
import { getMerchantPreviewSession } from "../../merchant-session";
import { startSquareSandbox } from "./square-actions";
import styles from "../../../platform.module.css";
import MerchantPayments from "../payments/MerchantPayments";
import CheckoutFrame, { CheckoutIssue, CheckoutMarketChoice, CheckoutTotals, CheckoutVerified } from "./CheckoutFrame";
import checkoutStyles from "./checkout.module.css";

export const metadata: Metadata = { title: "Checkout | Zayvi", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ product?: string | string[]; testOrder?: string | string[]; squareReturned?: string; squareError?: string; orderId?: string | string[]; market?: string | string[]; hammy?: string; variant?: string | string[]; channel?: string | string[]; fromPreview?: string | string[] }> }) {
  const { testOrder, squareReturned, squareError, orderId, market, product: selectedProduct, hammy, variant, channel, fromPreview } = await searchParams;
  const marketplace = channel === "marketplace";
  const selection = merchantCheckoutRoute(market, selectedProduct);
  const session = await getMerchantPreviewSession();
  const manualSku = parseMerchantVariantSku(variant);
  if (!session?.token) {
    redirect(marketplace && selection.kind === "checkout" && selection.productId
      ? merchantWorkspaceSignIn(olaMarketplaceCheckoutHref(selection.market, selection.productId) + (manualSku ? `&variant=${encodeURIComponent(manualSku)}` : ""))
      : merchantWorkspaceSignIn(merchantCheckoutDestination(market, selectedProduct, hammy, variant)));
  }
  const firstProduct = market === undefined && selectedProduct === undefined
    ? await session.runtime.firstProduct.read(session.token).catch(() => null)
    : null;
  const route = merchantCheckoutRoute(market, selectedProduct, firstProduct?.market);
  if (route.kind === "select-market") return <CheckoutMarketChoice />;
  if (route.kind === "select-product") return <CheckoutMarketChoice invalidProduct market={route.market} />;
  const { sample } = route;
  const productId = "productId" in route ? route.productId : undefined;
  const previewReturn = !marketplace && productId ? merchantCheckoutPreviewReturn(fromPreview, route.market) : undefined;
  const hammyCheckout = hammy === "1" && route.market === "GB" && Boolean(productId);
  const squareReturn = route.market === "GB" && squareReturned === "1";
  if (marketplace && (!productId || hammyCheckout || (!squareReturn &&
      !await readOlaMarketplaceCheckoutListing(session.runtime, session.token, route.market, productId).catch(() => null)))) {
    return (
      <CheckoutFrame market={route.market} provider={route.market === "GB" ? "Square Sandbox" : "Kredal Pay"} marketplace>
        <CheckoutIssue title="Marketplace listing unavailable">
          <p>Open a published listing from Marketplace while signed in to Ola in Preview.</p>
        </CheckoutIssue>
      </CheckoutFrame>
    );
  }
  const variantSku = hammyCheckout ? parseHammySquareVariant(variant) : manualSku;
  const hammySelection = hammyCheckout && productId && squareReturned !== "1"
    ? await readHammySquareListing(session, session.token, productId).catch(() => null)
    : null;
  if (hammyCheckout && squareReturned !== "1" && !hammySelection) return <CheckoutMarketChoice invalidProduct market="GB" />;
  const kredalReturn = route.market === "NG" && typeof testOrder === "string";
  if (!hammyCheckout && productId && !squareReturn && !kredalReturn) {
    const products = await session.runtime.firstProduct.list(session.token).catch(() => null);
    const product = products?.find(item => item.id === productId && item.market === route.market &&
      isOnMerchantSalesChannel(item.salesChannel, marketplace ? "marketplace" : "storefront"));
    if (!product) return <CheckoutMarketChoice invalidProduct market={route.market} />;
    const manualSelection = selectMerchantVariant(product.variants, variantSku ?? undefined);
    if (product.variants?.length && !manualSelection) {
      return (
        <CheckoutFrame market={route.market} provider={route.market === "GB" ? "Square Sandbox" : "Kredal Pay"} marketplace={marketplace} previewReturn={previewReturn}>
          <CheckoutIssue title={variant !== undefined ? "That size is unavailable" : "Choose a size"}>
            <p>{product.name}</p>
            <form method="get" className={checkoutStyles.variantForm}>
              <input type="hidden" name="market" value={route.market} />
              <input type="hidden" name="product" value={productId} />
              {marketplace && <input type="hidden" name="channel" value="marketplace" />}
              {previewReturn && <input type="hidden" name="fromPreview" value={previewReturn} />}
              <label>Size
                <select name="variant" defaultValue="" required>
                  <option value="" disabled>Choose a size</option>
                  {product.variants.map(item => <option key={item.sku} value={item.sku} disabled={item.stock === 0}>
                    {item.size}{item.stock === 0 ? " (sold out)" : ""}
                  </option>)}
                </select>
              </label>
              <button className={checkoutStyles.secondaryAction} disabled={!product.variants.some(item => item.stock > 0)}>Review delivery</button>
            </form>
          </CheckoutIssue>
        </CheckoutFrame>
      );
    }
    if (variant !== undefined && !manualSelection) return <CheckoutMarketChoice invalidProduct market={route.market} />;
  }
  if (route.market === "GB") {
    const quote = hammyCheckout
      ? hammySelection && variantSku
        ? buildHammySquareQuote(hammySelection.store.id, hammySelection.listing,
          await session.runtime.delivery.read(session.token, "GB").catch(() => null), variantSku)
        : null
      : await (marketplace && productId ? readOlaMarketplaceSquareQuote(session, session.token, productId, manualSku ?? undefined)
        : sample ? readSquareSampleQuote(session, session.token) : readSquareQuote(session, session.token, productId, manualSku ?? undefined)).catch(() => null);
    let confirmedQuote: typeof quote = null;
    let testOrderNumber: string | undefined;
    const result = squareReturn
      ? await verifySquareCheckout((await cookies()).get(squareCheckoutCookie)?.value, session.token, orderId, {
        // Square's hosted Sandbox panel can return without an order ID.
        allowMissingOrderId: true,
        recordPayment: productId ? async (payment, savedQuote) => {
          if (!savedQuote || savedQuote.productId !== productId || savedQuote.total !== payment.amountMinor ||
              Boolean(savedQuote.marketplace) !== marketplace) return Promise.resolve(false);
          if (Boolean(savedQuote.variantSku) !== hammyCheckout ||
              (savedQuote.manualVariant?.sku ?? savedQuote.variantSku) !== (variantSku ?? undefined)) return Promise.resolve(false);
          confirmedQuote = savedQuote;
          const saved = await session.runtime.recordSquareOrder(session.token!, {
            ...payment, storeId: savedQuote.storeId, productId, productName: savedQuote.product,
            priceMinor: savedQuote.price, deliveryMinor: savedQuote.shipping,
            ...(savedQuote.variantSku ? { variantSku: savedQuote.variantSku } : {}),
            ...(savedQuote.manualVariant ? { manualVariant: savedQuote.manualVariant } : {}),
            ...(savedQuote.stockAttempt ? { stockAttempt: savedQuote.stockAttempt } : {}),
          });
          if (saved) testOrderNumber = merchantSquareOrderIdentity(payment.squareOrderId).orderNumber;
          return saved;
        } : undefined,
      }).catch(() => "unavailable")
      : null;
    const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
    const trackingHref = testOrderNumber && testOrderTrackingHref(testOrderNumber);
    const summaryQuote = squareReturn && productId ? confirmedQuote : quote;
    return (
      <CheckoutFrame market="GB" provider="Square Sandbox" sample={sample} marketplace={marketplace} previewReturn={previewReturn} summary={summaryQuote && (
        <CheckoutTotals product={[summaryQuote.product, summaryQuote.manualVariant?.size ?? summaryQuote.variantLabel].filter(Boolean).join(" · ")}
          sku={summaryQuote.manualVariant?.sku} delivery={summaryQuote.area}
          subtotal={money.format(summaryQuote.price / 100)} shipping={money.format(summaryQuote.shipping / 100)} total={money.format(summaryQuote.total / 100)} />
      )}>
          {sample && <p>This sample order uses test products and delivery.</p>}
          {hammySelection && (
            <form method="get" className={checkoutStyles.variantForm}>
              <input type="hidden" name="market" value="GB" />
              <input type="hidden" name="hammy" value="1" />
              <input type="hidden" name="product" value={productId} />
              {previewReturn && <input type="hidden" name="fromPreview" value={previewReturn} />}
              <label>Colour and size
                <select name="variant" defaultValue={variantSku ?? ""} required>
                  <option value="" disabled>Choose a variant</option>
                  {hammySelection.listing.details?.variants.filter(item => item.available).map(item => (
                    <option key={item.sku} value={item.sku}>{item.colour} · {item.size}</option>
                  ))}
                </select>
              </label>
              <button className={checkoutStyles.secondaryAction}>Review UK delivery</button>
            </form>
          )}
          {squareReturned === "1" ? (
            <div>
              {result === "paid" ? <CheckoutVerified>{productId ? "Square test payment verified and recorded in Test orders." : "Square test payment verified."}</CheckoutVerified> : <p role="status">{
                result === "paid_unrecorded" ? "Square confirmed the test payment. Refresh this page to retry recording it in Test orders." :
                result === "pending" ? "Square has not confirmed payment yet. Refresh this page to check again." :
                "Zayvi could not verify this test payment. Check the Square sandbox dashboard."}</p>}
              <div className={checkoutStyles.resultLinks}>
                {result === "paid" && trackingHref && <Link className={checkoutStyles.secondaryAction} href={trackingHref}>Track this test order</Link>}
                {result === "paid" && productId && (
                  <Link className={checkoutStyles.primaryAction} href="/platform/app/workspace/orders?view=test">View test orders</Link>
                )}
                <Link className={checkoutStyles.secondaryAction} href={marketplace ? "/marketplace?market=GB" : "/platform/app/workspace/preview?market=GB&shop=collections"}>Continue browsing</Link>
              </div>
            </div>
          ) : hammyCheckout && !variantSku ? null : !quote ? (
            <CheckoutIssue title="The order total is unavailable">
              <p>Choose a UK product and confirm UK delivery settings before continuing.</p>
              <div className={checkoutStyles.resultLinks}>
                <Link className={checkoutStyles.secondaryAction} href={marketplace ? "/marketplace?market=GB" : previewReturn ?? "/platform/app/workspace/preview?market=GB"}>Choose a product</Link>
                <Link className={styles.textLink} href="/platform/app/workspace/delivery?market=GB">Open delivery settings</Link>
              </div>
            </CheckoutIssue>
          ) : !squareSandboxConfigured() || (hammyCheckout && !storeMayUseConnection("hammy", "square")) ||
              (marketplace && !storeMayUseConnection("ola", "square")) ? <CheckoutIssue title="Card testing is unavailable"><p>Return to checkout tests to review your UK setup.</p></CheckoutIssue> : (
            <>
              {hammyCheckout && <p>UK test delivery address<br />{hammySquareTestAddress.line1}, {hammySquareTestAddress.city}, {hammySquareTestAddress.postcode}, United Kingdom</p>}
              <p>Continue to Square to enter your sandbox card details.</p>
              {quote.manualVariant && <p>This checkout holds one unit of test stock for three minutes.</p>}
              <form action={startSquareSandbox.bind(null, randomUUID(), squareQuoteFingerprint(quote), sample, productId ?? undefined, quote.manualVariant?.sku ?? quote.variantSku, marketplace, hammyCheckout, previewReturn)}>
                <button className={checkoutStyles.primaryAction}>Continue to Square</button>
              </form>
            </>
          )}
          {squareError === "held" && <p role="alert">This size is held by another test checkout. Try again after the hold expires and Square confirms it is unpaid.</p>}
          {squareError === "soldout" && <p role="alert">This size has no test stock available.</p>}
          {squareError === "quote" && <p role="alert">The order changed. Review the current total before paying.</p>}
          {squareError === "1" && <p role="alert">Square checkout could not open. Try again shortly.</p>}
      </CheckoutFrame>
    );
  }
  return <MerchantPayments testOrder={testOrder} productId={productId ?? undefined} variantSku={manualSku ?? undefined} shopper marketplace={marketplace} previewReturn={previewReturn} />;
}
