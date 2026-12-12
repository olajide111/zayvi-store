import {ARTWORK_BASE, type VariantMapping} from "./hammy-fulfilment-map";

/**
 * Candidate new Hammy products, for read-only UK cost and shipping checks only. They are held: not sellable, no shop entry,
 * not seeded into the catalogue. One representative variant each (a light colour, size M). The artwork is an existing
 * hosted file because a cost check does not depend on the design; the Mark A files replace it when the product is built.
 */
const art = `${ARTWORK_BASE}steady-mark-navy.png`;
const cand = (sku: string, productId: string, printfulProduct: string, colour: string, size: string, printfulVariantId: number, placement: VariantMapping["placement"] = "default"): VariantMapping => ({
  sku, productId, printfulProduct, colour, size, printfulVariantId, artworkLabel: "Cost check only", artworkUrl: art, placement,
  status: "held", holdReason: "Candidate for cost checking. Not in the shop.", markets: { GB: "check", NG: "off" },
});

export const HAMMY_CANDIDATES: VariantMapping[] = [
  cand("HAM-C-LST-WHT-M", "candidate-long-sleeve-tee", "Bella+Canvas 3501 Unisex Long Sleeve Tee", "White", "M", 10143),
  cand("HAM-C-SWT-BNE-M", "candidate-relax-sweatshirt", "AS Colour 5160 Relax Crew Neck Sweatshirt", "Bone", "M", 25678),
  cand("HAM-C-HOO-BNE-M", "candidate-relax-hoodie", "AS Colour 5161 Relax Hoodie", "Bone", "M", 25476),
  cand("HAM-C-OVT-FBN-M", "candidate-oversized-tee", "AS Colour 5082 Oversized Faded Tee", "Faded Bone", "M", 17575),
  cand("HAM-C-BNI-BLK-OS", "candidate-pom-beanie", "Beechfield B426 Pom-Pom Beanie", "Black", "One size", 11733),
  cand("HAM-C-CAP-BLK-OS", "candidate-coastal-cap", "Comfort Colors Coastal Washed Cap", "Black", "One size", 53139, "front_dtf_hat"),
];
export const candidateBySku = (sku: string) => HAMMY_CANDIDATES.find((item) => item.sku === sku);
