import type { Metadata } from "next";
import MerchantStorefrontPreview from "./MerchantStorefrontPreview";

export const metadata: Metadata = { title: "Merchant storefront preview | Zayvi", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ market?: string }> }) {
  const { market } = await searchParams;
  return <MerchantStorefrontPreview requestedMarket={market} />;
}
