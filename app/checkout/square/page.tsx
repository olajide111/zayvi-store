import { cookies, headers } from "next/headers";
import Link from "next/link";
import { squareCheckoutCookie, verifySquareCheckout } from "@/lib/merchant-square-preview";
import { merchantPreviewOrigin } from "@/lib/merchant-preview-connection";

export default async function SquareCheckoutResult({ searchParams }: {
  searchParams: Promise<{ order?: string | string[]; orderId?: string | string[] }>;
}) {
  const { order, orderId } = await searchParams;
  const host = (await headers()).get("host");
  const result = host === new URL(merchantPreviewOrigin).host &&
      typeof order === "string" && /^[A-Za-z0-9_.:-]{1,64}$/.test(order)
    ? await verifySquareCheckout((await cookies()).get(squareCheckoutCookie)?.value, "buyer:" + order, orderId, { allowMissingOrderId: true }).catch(() => "unavailable")
    : "unavailable";
  return (
    <main className="mx-auto max-w-xl px-6 py-12">
      <h1 className="text-3xl font-semibold">UK test checkout</h1>
      <p role="status" className="mt-4">{result === "paid" ? "Square test payment verified." :
        result === "pending" ? "Square has not confirmed payment yet. Refresh this page to check again." :
        "Zayvi could not verify this Square test payment."}</p>
      <p className="mt-3">Preview only. No real money moves and nothing will be shipped.</p>
      <Link className="mt-6 inline-block underline" href="/?market=GB">Continue shopping</Link>
    </main>
  );
}
