import { hammyCatalogueUuid } from "./hammy-catalogue-ids";
import { HAMMY_PRINT_PRODUCTS } from "./hammy-pilot";
import { HAMMY_HELD_PRODUCT_IDS, HAMMY_VARIANT_MAP } from "./hammy-fulfilment-map";

export type HammyCatalogueSeed = {
  products: {
    uuid: string; productId: string; name: string; priceGbp: number; image: string;
    colours: string[]; sizes: string[]; variants: { sku: string; colour: string; size: string }[];
  }[];
};

/** The five launched print products (the held new range is added once its artwork is hosted and costs are checked), UK only, with only variants that are sellable. Built from the same data the shop shows. */
export function buildHammyCatalogueSeed(): HammyCatalogueSeed {
  return {
    products: HAMMY_PRINT_PRODUCTS.filter((product) => !HAMMY_HELD_PRODUCT_IDS.includes(product.id)).map((product) => {
      const variants = HAMMY_VARIANT_MAP.filter((v) => v.productId === product.id && v.status === "sellable")
        .map((v) => ({ sku: v.sku, colour: v.colour, size: v.size }));
      return {
        uuid: hammyCatalogueUuid(product.id), productId: product.id, name: product.name, priceGbp: product.price, image: product.image,
        colours: [...new Set(variants.map((v) => v.colour))], sizes: [...new Set(variants.map((v) => v.size))], variants,
      };
    }),
  };
}
