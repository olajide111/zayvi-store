import type { Metadata } from "next";
import MerchantStorefrontPreview from "../../MerchantStorefrontPreview";

export const metadata: Metadata = { title: "Merchant collection preview | Zayvi", robots: { index: false, follow: false } };

export default async function Page({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ market?: string }>;
}) {
  const [{ slug }, { market }] = await Promise.all([params, searchParams]);
  return <MerchantStorefrontPreview requestedMarket={market} collectionSlug={slug} />;
}
