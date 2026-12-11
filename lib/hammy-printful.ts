import { HAMMY_PRINT_PRODUCTS } from "./hammy-pilot";

/**
 * Printful as Hammy's print-on-demand fulfilment provider, and which Hammy products it handles.
 * Pilot registry kept in code: it carries no secrets and creates no orders. Statuses change only when the work is verified.
 */
export const PRINTFUL_SUPPLIER = {
  code: "PRINTFUL",
  name: "Printful",
  kind: "Print-on-demand fulfilment provider",
  store: "Hammy",
  website: "https://www.printful.com",
  draftsPage: "/admin/printful",
  status: "Drafts tested · Live fulfilment pending",
  registry: { supplierType: "dropship", marketCode: "GB", fulfilmentModel: "supplier_fulfilled" },
} as const;

export type PrintfulProductLink = {
  productId: string;
  printfulProduct: string;
  artwork: string;
  placement: string;
  testDraftOrderId: string;
};

/** One entry per Hammy print product. Test drafts are unconfirmed, unpaid and unpublished. */
export const PRINTFUL_PRODUCT_LINKS: PrintfulProductLink[] = [
  { productId: "hammy-print-build-slowly-tee", printfulProduct: "Bella+Canvas 3001 Unisex Staple T-Shirt", artwork: "Build Slowly (navy)", placement: "Front", testDraftOrderId: "194454906" },
  { productId: "hammy-print-still-becoming-hoodie", printfulProduct: "Gildan 18500 Unisex Heavy Blend Hoodie", artwork: "Still Becoming (navy)", placement: "Back", testDraftOrderId: "194461830" },
  { productId: "hammy-print-steady-always-polo", printfulProduct: "Gildan 64800 Unisex Pique Polo Shirt", artwork: "Steady Always (navy)", placement: "Left chest (DTFlex)", testDraftOrderId: "194570633" },
  { productId: "hammy-print-quiet-confidence-crop", printfulProduct: "AS Colour 4062 Women's Crop Top", artwork: "Quiet Confidence, narrow (navy)", placement: "Front", testDraftOrderId: "194465391" },
  { productId: "hammy-print-steady-always-cap", printfulProduct: "Yupoong 6245CM Classic Dad Hat", artwork: "Steady Always (navy)", placement: "Cap front (DTFlex)", testDraftOrderId: "194570637" },
];

export type PrintfulSupplierProduct = PrintfulProductLink & { name: string; price: number; category: string };

/** The Hammy products Printful handles, joined to the live catalogue so names and prices never drift. */
export function printfulSupplierProducts(): PrintfulSupplierProduct[] {
  return PRINTFUL_PRODUCT_LINKS.flatMap(link => {
    const product = HAMMY_PRINT_PRODUCTS.find(item => item.id === link.productId);
    return product ? [{ ...link, name: product.name, price: product.price, category: product.category }] : [];
  });
}

/** Finds an existing registry record for Printful, so the Add button never creates a second one. */
export function findPrintfulRegistryRecord<T extends { name?: string | null; website?: string | null; supplierCode?: string | null }>(suppliers: T[]): T | undefined {
  return suppliers.find(item => /printful/i.test(`${item.name ?? ""} ${item.website ?? ""} ${item.supplierCode ?? ""}`));
}
