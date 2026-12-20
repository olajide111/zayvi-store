"use client";

import { useRef, type ReactNode } from "react";
import ThemedShop from "@/components/themes/ThemedShop";
import type { AdireHomepageCampaign } from "@/components/themes/AfricanShopExperience";
import type { StudioTheme } from "@/lib/theme-registry";
import type { StorefrontComposition } from "@/lib/storefront-composition";
import type { StudioProduct } from "@/lib/theme-studio";
import { previewVariantBagId, type MerchantVariantSelection } from "@/lib/merchant-variants";
import { themeProductPrice } from "@/lib/theme-catalogue";
import { PreviewBagDialog } from "./PreviewBag";
import { usePreviewBag } from "./usePreviewBag";

type PreviewProduct = StudioProduct & { checkoutHref: string };
type BagProduct = Pick<PreviewProduct, "id" | "name" | "price" | "currency" | "checkoutHref"> & Partial<MerchantVariantSelection>;
export default function MerchantThemeShop({ theme, storeId, storeName, headline, intro, font, market, products, bagProducts, collection, browseCollections, homeHref, browseHref, menu, marketSelector, collections, content, collectionContent, campaign, composition }: {
  theme: StudioTheme;
  storeId: string;
  storeName: string;
  headline: string;
  intro?: string;
  font: string;
  market: "GB" | "NG";
  products: StudioProduct[];
  bagProducts: BagProduct[];
  collection?: string;
  browseCollections: boolean;
  homeHref: string;
  browseHref: string;
  menu: ReadonlyArray<{ anchor: string; label: string }>;
  marketSelector: ReactNode;
  collections: ReactNode;
  content: ReactNode;
  collectionContent: ReactNode;
  campaign?: AdireHomepageCampaign;
  composition?: StorefrontComposition;
}) {
  const [selectedId, selectProduct] = usePreviewBag(storeId, market);
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = bagProducts.find(product => product.id === selectedId);

  return (
    <>
      <ThemedShop
        theme={theme} brand={storeName} headline={headline} motion="off" font={font}
        view={collection || browseCollections ? "collection" : "home"}
        source="merchant" palette="theme" market={market} composition={composition}
        merchantPreview={{ intro, marketSelector, menu, collections, collectionName: collection, homeHref, browseHref, browseCollections, content, collectionContent, campaign }}
        shopping={{
          products,
          loading: false,
          error: "",
          retry: () => window.location.reload(),
          cartCount: selected ? 1 : 0,
          openCart: () => dialog.current?.showModal(),
          selectProduct: (id, sku) => {
            const selectionId = previewVariantBagId(id, sku);
            if (bagProducts.some(product => product.id === selectionId)) selectProduct(selectionId);
          },
        }}
      />
      <PreviewBagDialog
        dialogRef={dialog}
        selected={selected && { ...selected, price: themeProductPrice(selected) }}
        onClose={() => dialog.current?.close()}
        onRemove={() => selectProduct()}
      />
    </>
  );
}
