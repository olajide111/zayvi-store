"use client";

import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import ThemedShop from "@/components/themes/ThemedShop";
import type { AdireHomepageCampaign } from "@/components/themes/AfricanShopExperience";
import type { StudioTheme } from "@/lib/theme-registry";
import type { StorefrontComposition } from "@/lib/storefront-composition";
import type { StudioProduct } from "@/lib/theme-studio";
import { themeProductPrice } from "@/lib/theme-catalogue";
import { PreviewBagDialog } from "./PreviewBag";

type PreviewProduct = StudioProduct & { checkoutHref: string };
type BagProduct = Pick<PreviewProduct, "id" | "name" | "price" | "currency" | "checkoutHref">;
const bagChange = "zayvi-preview-bag-change";
const subscribeToBag = (notify: () => void) => {
  window.addEventListener(bagChange, notify);
  return () => window.removeEventListener(bagChange, notify);
};
const serverBag = () => null;

export default function MerchantThemeShop({ theme, storeId, storeName, headline, intro, font, market, products, bagProducts, collection, browseCollections, homeHref, browseHref, menu, marketSelector, collections, content, collectionContent, campaign, composition }: {
  theme: StudioTheme;
  storeId: string;
  storeName: string;
  headline: string;
  intro?: string;
  font: string;
  market: "GB" | "NG";
  products: PreviewProduct[];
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
  const bagKey = `zayvi:merchant-preview-bag:${storeId}:${market}`;
  const [transientId, setTransientId] = useState<string>();
  const storedId = useSyncExternalStore(subscribeToBag, () => {
    try { return sessionStorage.getItem(bagKey); } catch { return null; }
  }, serverBag);
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = bagProducts.find(product => product.id === (storedId ?? transientId));
  function selectProduct(id?: string) {
    try {
      if (id) sessionStorage.setItem(bagKey, id);
      else sessionStorage.removeItem(bagKey);
      window.dispatchEvent(new Event(bagChange));
    } catch {
      setTransientId(id);
    }
  }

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
          selectProduct,
        }}
      />
      <span className="sr-only" role="status">{selected ? `${selected.name} is in your test bag.` : ""}</span>
      <PreviewBagDialog
        dialogRef={dialog}
        selected={selected && { ...selected, price: themeProductPrice(selected) }}
        onClose={() => dialog.current?.close()}
        onRemove={() => selectProduct()}
      />
    </>
  );
}
