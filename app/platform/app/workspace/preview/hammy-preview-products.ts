import type { HammyMerchantListing } from "@/lib/hammy-merchant-catalogue";
import { HAMMY_PRINT_PRODUCTS } from "@/lib/hammy-pilot";
import type { StudioProduct } from "@/lib/theme-studio";

/** The existing UK catalogue supplies availability, prices and editable listing details. */
export function hammyPreviewProducts(listings: readonly HammyMerchantListing[]): (StudioProduct & { variantLabels: string[] })[] {
  return listings.flatMap(listing => {
    const { details, ukPrice } = listing;
    const original = HAMMY_PRINT_PRODUCTS.find(product => product.id === details?.productSlug);
    if (listing.status !== "active" || !details || !original || ukPrice === null) return [];
    const variantLabels = details.variants.filter(variant => variant.available).map(variant => `${variant.colour} · ${variant.size}`);
    return [{
      id: listing.id, name: listing.name, category: original.category,
      price: Number(ukPrice), currency: "GBP", image: original.image,
      description: details.description ?? original.description,
      availability: variantLabels.length ? "available" : "unavailable",
      variantLabels,
    }];
  });
}
