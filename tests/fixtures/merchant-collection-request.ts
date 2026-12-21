import type { HammyMerchantCatalogue } from "../../lib/hammy-merchant-catalogue";
import type { MerchantStorefrontDesign } from "../../lib/merchant-storefront-design";
import type { MerchantStorefrontTab } from "../../lib/merchant-preview-content";

let hammyCatalogue: HammyMerchantCatalogue | null = null;
let themes: { draft: MerchantStorefrontDesign; published: MerchantStorefrontDesign } | null = null;
let collections: MerchantStorefrontTab[] = [];
let independentMerchant = false;
export function useIndependentMerchant(value: boolean) {
  independentMerchant = value;
}
export function setHammyBuyerPreview(catalogue: HammyMerchantCatalogue | null) {
  hammyCatalogue = catalogue;
}
export function setBuyerPreviewThemes(value: typeof themes) {
  themes = value;
}
export function setBuyerPreviewCollections(value: MerchantStorefrontTab[]) {
  collections = value;
}

export async function headers() {
  return new Headers({ "x-vercel-ip-country": "GB" });
}

export async function checkBuyerPreviewAvailability(_market: string, _productId: string, _sku: string): Promise<string> {
  throw new Error("The stock check requires a buyer interaction.");
}

export async function getMerchantPreviewSession() {
  if (independentMerchant) return {
    token: "independent-test-session",
    runtime: {
      readStore: async () => ({ id: "independent-store", name: "Juniper Shop", slug: "juniper" }),
      firstProduct: {
        read: async () => null,
        list: async () => [
          { id: "juniper-gb", name: "Juniper travel pouch", category: "Travel", market: "GB", price: "19.50", isFirst: true,
            variants: [{ sku: "JUNIPER-S", size: "Small", stock: 3 }] },
          { id: "juniper-ng", name: "Juniper canvas tote", category: "Bags", market: "NG", price: "8500.00", isFirst: false },
        ],
      },
      content: { read: async () => themes ? { draft: { design: themes.draft }, published: { design: themes.published } } : null },
    },
  };
  if (hammyCatalogue) return {
    token: "hammy-test-session",
    runtime: {
      readStore: async () => ({ id: "hammy-store", name: "My Store - Hammy", slug: "hammy" }),
      firstProduct: { read: async () => null, list: async () => [], readHammy: async () => hammyCatalogue },
      content: { read: async () => themes ? { draft: { design: themes.draft }, published: { design: themes.published } } : null },
    },
  };
  return {
    token: "merchant-test-session",
    runtime: {
      readStore: async () => ({ id: "ola-store", slug: "ola", name: "Ola" }),
      firstProduct: {
        read: async () => null,
        list: async () => [
          { id: "ng-travel", category: "Travel", name: "Nigeria travel pouch", market: "NG", price: "3500.00",
            variants: [{ sku: "POUCH-S", size: "Small", stock: 1 }], previewStock: { "POUCH-S": "held" } },
          { id: "gb-home", category: "Home", name: "UK ceramic pot", market: "GB", price: "24.00" },
          { id: "ng-market", category: "Travel", name: "Marketplace-only organiser", market: "NG", price: "6900.00", salesChannel: "marketplace" },
          { id: "ng-both", category: "Travel", name: "Both-channel luggage tag", market: "NG", price: "1700.00", salesChannel: "both" },
        ],
      },
      content: { read: async () => ({ draft: { design: themes?.draft, tabs: [{ id: "2486afec-eb31-4cf2-a851-6d02cc4d2430", title: "Draft tab", body: "This must stay private." }] },
        published: {
          design: themes?.published,
          menu: ["collection", "about", "contact"],
          about: "Ola makes travel accessories.",
          contactEmail: "support@example.test",
          tabs: [...collections, { id: "befc3f06-6dc0-4a97-860e-1d59009cf243", title: "Size guide", body: "Check the product measurements before buying." }],
        } }) },
    },
  };
}
