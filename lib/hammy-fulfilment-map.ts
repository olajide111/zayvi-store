import { HAMMY_PRINT_PRODUCTS } from "./hammy-pilot";
import type { PrintfulPlacement } from "./printful/printful";

/**
 * Hammy SKU -> Printful variant, approved artwork and print placement, for every sellable colour and size.
 * UK only. Nigeria stays off until a variant has a verified delivery option and landed cost (Printful gives no import duty).
 * Variant IDs were read from Printful's catalogue; the admin mapping page re-checks each one live (stock, production cost,
 * shipping and delivery time) before it is trusted. Contains no secrets.
 */
export const ARTWORK_BASE = "https://d1a4ubvkp2b6va.cloudfront.net/print-designs/";

type ProductDef = {
  productId: string;
  code: string;
  printfulProduct: string;
  artworkLabel: string;
  artworkFile: string;
  placement: PrintfulPlacement;
  sizes: string[];
  colours: { name: string; code: string; variantIds: number[] }[];
};

const DEFS: ProductDef[] = [
  { productId: "hammy-print-build-slowly-tee", code: "TEE", printfulProduct: "Bella+Canvas 3001 Unisex Staple T-Shirt", artworkLabel: "Build Slowly (navy)", artworkFile: "build-slowly-navy.png", placement: "default", sizes: ["S", "M", "L", "XL"],
    colours: [{ name: "White", code: "WHT", variantIds: [4011, 4012, 4013, 4014] }, { name: "Ash", code: "ASH", variantIds: [4026, 4027, 4028, 4029] }, { name: "Light Blue", code: "LBL", variantIds: [4096, 4097, 4098, 4099] }] },
  { productId: "hammy-print-still-becoming-hoodie", code: "HOO", printfulProduct: "Gildan 18500 Unisex Heavy Blend Hoodie", artworkLabel: "Still Becoming (navy), back print", artworkFile: "still-becoming-navy.png", placement: "back", sizes: ["S", "M", "L", "XL", "2XL"],
    colours: [{ name: "White", code: "WHT", variantIds: [5522, 5523, 5524, 5525, 5526] }, { name: "Light Blue", code: "LBL", variantIds: [10841, 10842, 10843, 10844, 10845] }, { name: "Light Pink", code: "LPK", variantIds: [10849, 10850, 10851, 10852, 10853] }] },
  { productId: "hammy-print-steady-always-polo", code: "POL", printfulProduct: "Gildan 64800 Unisex Pique Polo Shirt", artworkLabel: "Steady Always (navy), left chest", artworkFile: "steady-mark-navy.png", placement: "chest_left_dtf", sizes: ["S", "M", "L", "XL", "2XL"],
    colours: [{ name: "White", code: "WHT", variantIds: [16772, 16773, 16774, 16775, 16776] }] },
  { productId: "hammy-print-quiet-confidence-crop", code: "CRP", printfulProduct: "AS Colour 4062 Women's Crop Top", artworkLabel: "Quiet Confidence, narrow (navy)", artworkFile: "quiet-confidence-crop-navy.png", placement: "default", sizes: ["XS", "S", "M", "L", "XL"],
    colours: [{ name: "Pale Pink", code: "PPK", variantIds: [17255, 17256, 17257, 17258, 17259] }, { name: "Bone", code: "BON", variantIds: [20233, 20234, 20235, 20236, 20237] }, { name: "Ecru", code: "ECR", variantIds: [16099, 16100, 16101, 16102, 16103] }] },
  { productId: "hammy-print-steady-always-cap", code: "CAP", printfulProduct: "Yupoong 6245CM Classic Dad Hat", artworkLabel: "Steady Always (navy), cap front", artworkFile: "steady-mark-navy.png", placement: "front_dtf_hat", sizes: ["One size"],
    colours: [{ name: "Light Blue", code: "LBL", variantIds: [7856] }, { name: "Pink", code: "PNK", variantIds: [7858] }, { name: "Stone", code: "STN", variantIds: [7859] }] },
];

export type FulfilmentMarket = "GB" | "NG";

export type VariantMapping = {
  sku: string;
  productId: string;
  printfulProduct: string;
  colour: string;
  size: string;
  printfulVariantId: number;
  artworkLabel: string;
  artworkUrl: string;
  placement: PrintfulPlacement;
  status: "sellable" | "held";
  holdReason?: string;
  markets: Record<FulfilmentMarket, "check" | "off">;
};

export const NIGERIA_OFF_REASON = "Off until a verified Printful delivery option and landed cost (including import duty) are recorded for the variant.";
const sizeCode = (size: string) => (size === "One size" ? "OS" : size);

export const HAMMY_VARIANT_MAP: VariantMapping[] = DEFS.flatMap(def => def.colours.flatMap(colour => def.sizes.map((size, index): VariantMapping => ({
  sku: `HAM-${def.code}-${colour.code}-${sizeCode(size)}`,
  productId: def.productId,
  printfulProduct: def.printfulProduct,
  colour: colour.name,
  size,
  printfulVariantId: colour.variantIds[index],
  artworkLabel: def.artworkLabel,
  artworkUrl: `${ARTWORK_BASE}${def.artworkFile}`,
  placement: def.placement,
  status: "sellable",
  markets: { GB: "check", NG: "off" },
}))));

/** Kept out of the sellable range until checked. Nothing here has a Hammy SKU. */
export const HELD_FULFILMENT_ITEMS = [
  { name: "Build Slowly tee, White 2XL", printfulVariantId: 4015, reason: "Variant ID inferred from the size order, not read from Printful. Verify before offering 2XL." },
  { name: "Tote bag", printfulVariantId: null, reason: "Not available for our Printful selling region." },
  { name: "Two-piece set", printfulVariantId: null, reason: "Held back on cost: Printful joggers are all-over-print only." },
] as const;

export const mappingBySku = (sku: string) => HAMMY_VARIANT_MAP.find(item => item.sku === sku);
export const mappingsForProduct = (productId: string) => HAMMY_VARIANT_MAP.filter(item => item.productId === productId);
export const hammyPrintProductName = (productId: string) => HAMMY_PRINT_PRODUCTS.find(item => item.id === productId)?.name ?? productId;

/** Sample recipients for read-only checks only. No order is created and nothing is sent. */
export const CHECK_RECIPIENTS: Record<FulfilmentMarket, { address1: string; city: string; country_code: string; state_code?: string; zip: string }> = {
  GB: { address1: "1 Test Street", city: "London", country_code: "GB", zip: "N1 1AA" },
  NG: { address1: "1 Test Street", city: "Lagos", country_code: "NG", state_code: "LA", zip: "100001" },
};

export type VariantCheckResult = {
  sku: string;
  market: FulfilmentMarket;
  checkedAt: string;
  variant: { inStock: boolean; regions: { region: string; status: string }[] } | null;
  shipping: { name: string; rate: number; currency: string; minDays: number | null; maxDays: number | null }[];
  estimate: { currency: string; subtotal: number | null; shipping: number | null; fulfilmentFee: number | null; total: number | null } | null;
  problems: string[];
};

export type CheckSummary = {
  verified: boolean;
  label: string;
  productionCost: number | null;
  cheapestShipping: { name: string; rate: number; minDays: number | null; maxDays: number | null } | null;
  total: number | null;
};

/** A variant counts as verified for a market only when it is in stock, has a shipping option, has a cost estimate and nothing failed. */
export function summariseVariantCheck(result: VariantCheckResult): CheckSummary {
  const cheapest = [...result.shipping].sort((a, b) => a.rate - b.rate)[0] ?? null;
  const productionCost = result.estimate && result.estimate.subtotal !== null ? Math.round((result.estimate.subtotal + (result.estimate.fulfilmentFee ?? 0)) * 100) / 100 : null;
  const inStock = result.variant?.inStock === true;
  const verified = inStock && cheapest !== null && result.estimate !== null && result.estimate.total !== null && result.problems.length === 0;
  const label = result.problems.length ? "Check failed" : !inStock ? "Not available" : !cheapest ? "No delivery option" : verified ? "Verified" : "Incomplete";
  return { verified, label, productionCost, cheapestShipping: cheapest, total: result.estimate?.total ?? null };
}
