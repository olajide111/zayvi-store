"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cancelKredalPayment, createKredalPayment, getKredalPayment, createKredalStoreConnection, getKredalStoreConnection, disconnectKredalStore } from "@/lib/kredal-pay";
import { kredalSellerBinding } from "@/lib/kredal-seller-binding";
import { readOlaMarketplaceCheckoutListing } from "@/lib/marketplace";
import { parseMerchantKredalConnection } from "@/lib/merchant-kredal-connection";
import { parseMerchantCheckoutProduct } from "@/lib/merchant-first-product";
import { parseMerchantVariantSku } from "@/lib/merchant-variants";
import { checkoutUrlIsValid } from "@/lib/merchant-test-checkout";
import { acceptKredalTestPayment } from "@/lib/merchant-test-checkout-payment";
import { merchantPreviewOrigin } from "@/lib/merchant-preview-connection";
import { storeMayUseConnection } from "@/lib/store-payment-scope";
import { getMerchantPreviewSession } from "../../merchant-session";

const paymentsPath = "/platform/app/workspace/payments";
const checkoutPath = "/platform/app/workspace/checkout";

function refreshPaymentPages() {
  revalidatePath(paymentsPath);
  revalidatePath(checkoutPath);
}

export async function updateTestConnection(_state: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  if (process.env.KREDAL_MODE !== "test" || !process.env.KREDAL_PLATFORM_KEY) {
    return { error: "Kredal Pay test mode is unavailable in this Preview." };
  }

  const intent = form.get("intent");
  if (intent !== "connect" && intent !== "refresh" && intent !== "disconnect") return { error: "Choose a connection action." };
  try {
    const current = await session.runtime.kredal.read(session.token);
    if (!current.ready) return { error: "Save delivery settings for Nigeria before connecting Kredal Pay." };

    const store = await session.runtime.readStore(session.token);
    if (intent === "connect") {
      if (!current.connection || current.connection.status === "revoked") {
        const provider = await createKredalStoreConnection({
          sellerRef: store.id, sellerName: store.name, idempotencyKey: "zayvi-test-connection-" + (current.connection?.id ?? store.id),
        });
        // New stores must complete approval before using the connection.
        const connection = parseMerchantKredalConnection({
          id: provider.id, status: "pending", approvalUrl: provider.approve_url,
        });
        if (!connection?.approvalUrl || (provider.status && provider.status !== "pending")) {
          throw new Error("Kredal did not return a pending approval.");
        }
        await session.runtime.kredal.save(session.token, connection);
      }
    } else {
      if (!current.connection) return { error: "Start a test connection before checking its status." };
      const provider = await getKredalStoreConnection(current.connection.id);
      const binding = kredalSellerBinding(provider, current.connection.id, store);
      if (intent === "disconnect") {
        if (binding === "different_payee") await disconnectKredalStore(current.connection.id);
        else if (binding !== "different_store" && binding !== "revoked") return { error: "This connection is unavailable for replacement." };
        await session.runtime.kredal.save(session.token, { id: current.connection.id, status: "revoked", approvalUrl: null });
        refreshPaymentPages();
        return {};
      }
      if (binding !== "active" && binding !== "pending" && binding !== "revoked") {
        return { error: "Kredal could not confirm the payee for this store. Check which business approved the connection." };
      }
      const connection = parseMerchantKredalConnection({
        id: provider.id, status: binding,
        approvalUrl: binding === "pending" ? current.connection.approvalUrl : null,
      });
      if (!connection) throw new Error("Kredal returned an invalid status.");
      if (connection.status !== current.connection.status) await session.runtime.kredal.save(session.token, connection);
    }
  } catch {
    console.warn("merchant_kredal_test_connection_unconfirmed");
    return { error: "We couldn’t confirm the Kredal Pay test connection. Try again shortly." };
  }

  revalidatePath(paymentsPath);
  return {};
}

type TestCheckoutFeedback = { error?: string; message?: string };

export async function updateTestCheckout(_state: TestCheckoutFeedback, form: FormData): Promise<TestCheckoutFeedback> {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");
  if (process.env.KREDAL_MODE !== "test" || !process.env.KREDAL_PLATFORM_KEY) {
    return { error: "Kredal Pay test mode is unavailable in this Preview." };
  }

  const intent = form.get("intent");
  if (intent !== "start" && intent !== "restart" && intent !== "verify") return { error: "Choose a test checkout action." };
  const previousReference = form.get("previousReference");
  if (intent !== "start" && typeof previousReference !== "string") {
    return { error: "Refresh Payments before starting another test." };
  }

  const rawVariant = form.get("variantSku");
  const variantSku = rawVariant === null ? undefined : parseMerchantVariantSku(rawVariant);
  const rawProduct = form.get("productId");
  const productId = rawProduct === null ? undefined : parseMerchantCheckoutProduct(rawProduct);
  if (variantSku === null || (variantSku && !productId)) return { error: "Choose an available size again." };
  if (productId === null) return { error: "Choose a Nigeria catalogue product again." };
  const marketplace = intent !== "verify" && form.get("channel") === "marketplace";

  let checkoutUrl: string | undefined;
  try {
    const listing = marketplace && productId && storeMayUseConnection("ola", "kredal")
      ? await readOlaMarketplaceCheckoutListing(session.runtime, session.token, "NG", productId)
      : null;
    if (marketplace && !listing) return { error: "This Marketplace listing is unavailable for test checkout." };
    const [store, setup] = await Promise.all([
      session.runtime.readStore(session.token), session.runtime.kredal.read(session.token),
    ]);
    const connection = setup.connection;
    if (!setup.ready || connection?.status !== "active" ||
      kredalSellerBinding(await getKredalStoreConnection(connection.id), connection.id, store) !== "active") {
      return { error: "Confirm the Kredal payee in Payments before running this checkout." };
    }
    const checkout = session.runtime.checkout;
    if (intent !== "verify") {
      const { order, stock } = intent === "restart" && typeof previousReference === "string"
        ? await checkout.restart(session.token, previousReference, productId, variantSku, marketplace)
        : await checkout.start(session.token, productId, variantSku, marketplace);
      if (stock) return { error: stock === "held" ? "This size is held by another test checkout." : "This size has no test stock available." };
      if (!order) return { error: "Save delivery settings and connect Kredal Pay in test mode first." };
      if (order.connectionId !== connection.id) return { error: "Reopen Payments to refresh your test checkout." };
      if (listing && (order.productId !== listing.id || order.quote.product !== listing.name ||
          order.quote.priceMinor !== Math.round(Number(listing.price) * 100))) {
        return { error: "The Marketplace listing changed. Open it again to review the current price." };
      }
      let current = order.payment;
      if (!current) {
        const callback = new URL(checkoutPath, merchantPreviewOrigin);
        callback.searchParams.set("testOrder", order.reference);
        callback.searchParams.set("market", "NG");
        if (order.productId) callback.searchParams.set("product", order.productId);
        if (order.quote.variant) callback.searchParams.set("variant", order.quote.variant.sku);
        if (marketplace) callback.searchParams.set("channel", "marketplace");
        const provider = await createKredalPayment({
          connectionId: order.connectionId,
          amountMinor: order.quote.priceMinor + order.quote.deliveryMinor,
          reference: order.reference,
          idempotencyKey: order.reference,
          description: "Zayvi merchant test order " + order.reference,
          callbackUrl: callback.href,
          metadata: { mode: "test", zayvi_merchant_test_reference: order.reference },
          expiresInHours: 2,
          preferredMethod: "card",
        });
        const payment = acceptKredalTestPayment(order, provider, true);
        if (!payment) throw new Error("Kredal did not return a valid checkout.");
        const saved = await checkout.save(session.token, payment);
        current = saved.order?.payment ?? null;
      }
      refreshPaymentPages();
      if (!current || current.status !== "pending" || !checkoutUrlIsValid(current.checkoutUrl)) {
        return { message: "Review the status shown for your test order." };
      }
      checkoutUrl = current.checkoutUrl;
    } else {
      const { order } = await checkout.read(session.token);
      if (!order?.payment || order.connectionId !== connection.id || order.reference !== previousReference) return { error: "Reload the current test order before verifying payment." };
      let provider = await getKredalPayment(order.connectionId, order.payment.paymentId);
      let verified = acceptKredalTestPayment(order, provider);
      if (verified?.status === "pending" && order.stockHeldUntil && order.stockHeldUntil <= Date.now()) {
        await cancelKredalPayment(order.connectionId, order.payment.paymentId).catch(() => null);
        provider = await getKredalPayment(order.connectionId, order.payment.paymentId);
        verified = acceptKredalTestPayment(order, provider);
      }
      if (!verified) throw new Error("Kredal payment verification did not match the test order.");
      const saved = await checkout.save(session.token, verified);
      refreshPaymentPages();
      return {
        message: saved.order?.payment?.status === "pending"
          ? "Kredal still shows this test payment as pending. Complete the simulation in Kredal and check again."
          : order.stockHeldUntil && ["cancelled", "expired", "failed"].includes(saved.order?.payment?.status ?? "")
            ? "Kredal confirmed the payment did not complete. The test stock is available again."
            : "The test order shows the latest verified payment status.",
      };
    }
  } catch {
    console.warn(intent === "verify" ? "merchant_test_payment_unconfirmed" : "merchant_test_checkout_unconfirmed");
    if (intent === "restart") refreshPaymentPages();
    return {
      error: intent !== "verify"
        ? "We couldn’t open the Kredal test checkout. Try again to continue the same test order."
        : "We couldn’t verify the test payment with Kredal. Check again shortly.",
    };
  }
  redirect(checkoutUrl);
}
