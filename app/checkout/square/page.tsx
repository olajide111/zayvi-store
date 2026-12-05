import { callZayviAwsApi } from "@/lib/aws-api";
import { cookies, headers } from "next/headers";
import CheckoutResultShell from "@/components/CheckoutResultShell";
import ClearBasketOnPaid from "@/components/ClearBasketOnPaid";
import { squareCheckoutCookie, verifySquareCheckout } from "@/lib/merchant-square-preview";
import { merchantPreviewOrigin } from "@/lib/merchant-preview-connection";

const resultText: Record<string, string> = {
  paid: "Square test payment verified and recorded in Zayvi.",
  paid_unrecorded: "Square confirmed the test payment. Zayvi has not recorded it yet. Refresh this page to retry recording the same payment.",
  pending: "Square has not confirmed payment yet. Refresh this page to check again.",
  missing_checkout: "This browser has no saved Square checkout for this return. Open the return link in the browser where you started the Square test.",
  expired_checkout: "The saved Square checkout has expired. Check the original payment in the Square sandbox dashboard.",
  checkout_mismatch: "This return does not match the last Square checkout opened in this browser.",
  order_mismatch: "Square returned different order details. Zayvi could not confirm the saved test total.",
  payment_mismatch: "Square returned different payment details. Zayvi could not match them to this test order.",
  refunded: "Square indicates this test payment was refunded.",
  unconfigured: "Square sandbox verification is unavailable on this deployment.",
  provider_error: "Zayvi could not reach or read the payment from Square. Refresh to check the same payment again.",
};

export default async function SquareCheckoutResult({ searchParams }: {
  searchParams: Promise<{ order?: string | string[]; orderId?: string | string[] }>;
}) {
  const { order, orderId } = await searchParams;
  const host = (await headers()).get("host");
  const result = host === new URL(merchantPreviewOrigin).host &&
      typeof order === "string" && /^[A-Za-z0-9_.:-]{1,64}$/.test(order)
    ? await verifySquareCheckout((await cookies()).get(squareCheckoutCookie)?.value, "buyer:" + order, orderId, {
        allowMissingOrderId: true,
        async recordPayment(payment) {
          const response = await callZayviAwsApi("/payment-attempts/square/sandbox-confirm", {
            method: "POST", body: { ...payment, orderNumber: order },
          });
          return response.ok && (response.data as { recorded?: unknown } | null)?.recorded === true;
        },
      }).catch(() => "provider_error")
    : "unavailable";
  return (
    <CheckoutResultShell market="GB" heading="UK test checkout" paid={result === "paid"}>
      <ClearBasketOnPaid market="GB" paid={result === "paid"} />
      <p role="status" className="font-semibold text-[#111]">{resultText[result] ?? "Zayvi could not verify this Square test payment."}</p>
      <p>Preview only. No real money moves and nothing will be shipped.</p>
    </CheckoutResultShell>
  );
}
