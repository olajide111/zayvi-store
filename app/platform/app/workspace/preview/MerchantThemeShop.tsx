"use client";

import { useRef, useState, type ReactNode } from "react";
import ThemedShop from "@/components/themes/ThemedShop";
import type { AdireHomepageCampaign } from "@/components/themes/AfricanShopExperience";
import type { StudioTheme } from "@/lib/theme-registry";
import type { StudioProduct } from "@/lib/theme-studio";
import { themeProductPrice } from "@/lib/theme-catalogue";
import { PreviewBagDialog } from "./PreviewBag";

type PreviewProduct = StudioProduct & { checkoutHref: string };

export default function MerchantThemeShop({ theme, storeName, headline, intro, font, market, products, collection, menu, marketSelector, collections, content, campaign }: {
  theme: StudioTheme;
  storeName: string;
  headline: string;
  intro?: string;
  font: string;
  market: "GB" | "NG";
  products: PreviewProduct[];
  collection?: string;
  menu: ReadonlyArray<{ anchor: string; label: string }>;
  marketSelector: ReactNode;
  collections: ReactNode;
  content: ReactNode;
  campaign?: AdireHomepageCampaign;
}) {
  const [selectedId, setSelectedId] = useState<string>();
  const dialog = useRef<HTMLDialogElement>(null);
  const selected = products.find(product => product.id === selectedId);

  return (
    <>
      <ThemedShop
        theme={theme} brand={storeName} headline={headline} motion="off" font={font}
        view={collection ? "collection" : "home"} initialCategory={collection}
        source="merchant" palette="theme" market={market}
        merchantPreview={{ intro, marketSelector, menu, collections, collectionName: collection, content, campaign }}
        shopping={{
          products,
          loading: false,
          error: "",
          retry: () => window.location.reload(),
          cartCount: selected ? 1 : 0,
          openCart: () => dialog.current?.showModal(),
          selectProduct: setSelectedId,
        }}
      />
      <span className="sr-only" role="status">{selected ? `${selected.name} is in your test bag.` : ""}</span>
      <PreviewBagDialog
        dialogRef={dialog}
        selected={selected && { ...selected, price: themeProductPrice(selected) }}
        onClose={() => dialog.current?.close()}
        onRemove={() => setSelectedId(undefined)}
      />
    </>
  );
}
