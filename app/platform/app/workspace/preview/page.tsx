import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ImageIcon } from "lucide-react";
import DefaultStoreHeroFrame from "@/components/pilots/DefaultStoreHeroFrame";
import shop from "@/components/pilots/default-store-shop.module.css";
import { INITIAL_MARKETS } from "@/lib/commerce-intelligence";
import { getMerchantPreviewSession } from "../../merchant-session";

import PreviewBag from "./PreviewBag";

export const metadata: Metadata = { title: "Merchant storefront preview | Zayvi", robots: { index: false, follow: false } };

export default async function MerchantStorefrontPreview() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect("/platform/app/onboarding?error=merchant_sign_in_failed");

  const product = await session.runtime.firstProduct.read(session.token).catch(() => undefined);
  const market = product && INITIAL_MARKETS[product.market];
  const price = market && product && new Intl.NumberFormat(market.locale, {
    style: "currency", currency: market.currency,
  }).format(Number(product.price));

  return (
    <div id="merchant-preview-top" className={shop.shop}>
      <div className={shop.preview}>
        Private storefront preview · Test mode{" · "}
        <Link href="/platform/app/workspace">Back to setup</Link>
      </div>
      <PreviewBag
        storeName={store.name}
        marketLabel={market ? `${market.name} · ${market.currency}` : undefined}
        product={product ? { name: product.name, price: price || product.price, testMarket: product.market === "NG" } : undefined}
        hero={
          <DefaultStoreHeroFrame
            headingId="merchant-preview-title"
            intro={`Welcome to ${store.name}.`}
            actions={<a className={shop.primary} href="#merchant-preview-collection">View collection</a>}
            collection={null}
          />
        }
      >
        {product ? (
          <>
            <div className={`${shop.cardPhoto} ${shop.placeholder}`}><ImageIcon size={22} aria-hidden="true" /><p>No product photo</p></div>
            <p className={shop.cardCategory}>{product.industry}</p>
            <h3 className={shop.cardTitle}>{product.name}</h3>
            <p className={shop.cardPrice}>{price}</p>
            {product.description && <p>{product.description}</p>}
          </>
        ) : (
          <p role="status">{product === null ? "Add your first product to see it here." : "Your catalogue is temporarily unavailable. Try again shortly."}</p>
        )}
      </PreviewBag>
    </div>
  );
}
