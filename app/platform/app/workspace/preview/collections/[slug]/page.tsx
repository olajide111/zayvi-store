import type { Metadata } from "next";
import MerchantStorefrontPreview, { type MerchantPreviewQuery } from "../../MerchantStorefrontPreview";

export const metadata: Metadata = { title: "Merchant collection preview | Zayvi", robots: { index: false, follow: false } };

export default async function Page({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<MerchantPreviewQuery>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  return <MerchantStorefrontPreview query={query} collectionSlug={slug} />;
}
