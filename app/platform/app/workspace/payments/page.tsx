import type { Metadata } from "next";
import MerchantPayments from "./MerchantPayments";

export const metadata: Metadata = { title: "Payments | Zayvi", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ testOrder?: string | string[]; market?: string | string[] }> }) {
  const { testOrder, market } = await searchParams;
  return <MerchantPayments testOrder={testOrder} requestedMarket={market} />;
}
