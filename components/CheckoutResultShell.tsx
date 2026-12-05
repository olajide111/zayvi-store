import Link from "next/link";
import type { ReactNode } from "react";

/** Shared look for test-payment return pages: store header, clear result, and an obvious way back to the shop. */
export default function CheckoutResultShell({
  market,
  heading,
  paid,
  children,
}: {
  market: "GB" | "NG";
  heading: string;
  paid: boolean;
  children: ReactNode;
}) {
  const shop = `/?market=${market}`;
  return (
    <div className="min-h-screen bg-[#f8f8f6] text-[#111]">
      <div className="bg-[#111] px-4 py-2.5 text-center text-xs text-white">ZAYVI STORE PREVIEW · Test payment, no real money</div>
      <header className="flex items-center justify-between border-b border-[#eee] bg-white px-6 py-4">
        <Link href={shop} className="text-[22px] font-black text-[#111] no-underline">
          ZAYVI<span className="text-[#16a34a]">.</span>
        </Link>
        <Link href={shop} className="inline-flex min-h-11 items-center text-sm">Continue shopping</Link>
      </header>
      <main className="mx-auto max-w-xl px-6 py-10">
        <div className="rounded-2xl border border-[#eee] bg-white p-6">
          {paid && <div aria-hidden="true" className="mb-3 text-3xl text-[#16a34a]">✓</div>}
          <h1 className="text-2xl font-extrabold">{paid ? "Thank you. Payment received" : heading}</h1>
          <div className="mt-3 space-y-2 text-sm text-[#52635b]">{children}</div>
          <Link
            href={shop}
            className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#17251e] px-6 text-sm font-bold text-white no-underline"
          >
            Back to the shop
          </Link>
        </div>
      </main>
    </div>
  );
}
