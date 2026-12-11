import type { Metadata } from "next";
import MerchantStorefrontPreview, { type MerchantPreviewQuery } from "./MerchantStorefrontPreview";

export const metadata: Metadata = { title: "Merchant storefront preview | Zayvi", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<MerchantPreviewQuery> }) {
  const query = await searchParams;
  return <MerchantStorefrontPreview query={query} />;
}
