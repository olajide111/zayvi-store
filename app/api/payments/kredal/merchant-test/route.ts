import { getKredalPayment, getKredalStoreConnection } from "@/lib/kredal-pay";
import { verifyKredalWebhookSignature } from "@/lib/kredal-signature";
import { merchantPreviewOrigin } from "@/lib/merchant-preview-connection";
import { getMerchantPreviewRuntime } from "@/lib/merchant-preview-runtime-config";
import {
  confirmMerchantCheckoutProviderPayment, readMerchantCheckoutPaidEvent,
} from "@/lib/merchant-test-checkout-confirmation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.KREDAL_WEBHOOK_SECRET;
  const preview = getMerchantPreviewRuntime();
  if (new URL(request.url).origin !== merchantPreviewOrigin || !preview || process.env.KREDAL_MODE !== "test") {
    return new Response(null, { status: 404 });
  }
  if (!secret || !process.env.KREDAL_PLATFORM_KEY) return new Response(null, { status: 503 });

  const signatureHeader = request.headers.get("x-kredal-signature");
  if (!signatureHeader) return new Response(null, { status: 401 });
  try {
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody) > 1024 * 1024) return new Response(null, { status: 413 });
    if (!verifyKredalWebhookSignature({ rawBody, signatureHeader, secret })) {
      return new Response(null, { status: 401 });
    }

    const event = readMerchantCheckoutPaidEvent(JSON.parse(rawBody));
    if (!event) return new Response(null, { status: 400 });
    const [provider, connection] = await Promise.all([
      getKredalPayment(event.connectionId, event.paymentId, AbortSignal.timeout(6000)),
      getKredalStoreConnection(event.connectionId),
    ]);
    const verified = confirmMerchantCheckoutProviderPayment(event, provider, connection);
    // A paid event can arrive before the provider's resource reflects the change.
    if (!verified) return new Response(null, { status: 503 });
    const outcome = await preview.confirmCheckout(verified);
    if (outcome === "ignored") console.warn("merchant_checkout_confirmation_unmatched");
    return Response.json({ received: true });
  } catch {
    console.warn("merchant_checkout_confirmation_failed");
    return new Response(null, { status: 503 });
  }
}
