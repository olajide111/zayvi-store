"use server";

import { parseMerchantVariants } from "@/lib/merchant-variants";
import { parseProductVideoLink } from "@/lib/product-video";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { parseMerchantBrand, parseMerchantCategory, parseMerchantFirstProduct, parseMerchantSalesChannel, parseSupplierSource, type MerchantFirstProduct } from "@/lib/merchant-first-product";
import { getMerchantPreviewSession } from "../merchant-session";

type SaveState = {
  error?: string;
  values?: Record<Exclude<keyof MerchantFirstProduct, "supplier" | "variants">, string> & { supplier?: Record<string, string> };
  savedProduct?: MerchantFirstProduct;
};

function field(data: FormData, name: string, maxLength: number) {
  const value = data.get(name);
  return typeof value === "string" ? value.slice(0, maxLength + 1) : "";
}

export async function saveFirstProduct(_state: SaveState, data: FormData): Promise<SaveState> {
  return saveProduct(null, false, data);
}

export async function addCatalogueProduct(requestId: string | null, _state: SaveState, data: FormData): Promise<SaveState> {
  return saveProduct(requestId, true, data);
}

async function saveProduct(requestId: string | null, returnToCatalogue: boolean, data: FormData): Promise<SaveState> {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const values = {
    name: field(data, "name", 120),
    description: field(data, "description", 1000),
    category: field(data, "category", 64),
    industry: field(data, "industry", 64),
    market: field(data, "market", 2),
    fulfilment: field(data, "fulfilment", 24),
    price: field(data, "price", 11),
    videoUrl: field(data, "videoUrl", 500).trim(),
    brand: field(data, "brand", 80),
    salesChannel: field(data, "salesChannel", 16),
    supplier: {
      url: field(data, "supplierUrl", 500).trim(),
      company: field(data, "supplierCompany", 120),
      platform: field(data, "supplierPlatform", 16),
      variant: field(data, "supplierVariant", 120),
      itemCost: field(data, "supplierItemCost", 11),
      shipping: field(data, "supplierShipping", 11),
    },
  };
  if (parseMerchantBrand(values.brand) === null) return { error: "Enter a brand name of up to 80 characters.", values };
  if (values.videoUrl && !parseProductVideoLink(values.videoUrl)) return { error: "Enter a supported public social video link, or leave it blank.", values };
  const { supplier: source, salesChannel: rawChannel, ...details } = values;
  const salesChannel = rawChannel ? parseMerchantSalesChannel(rawChannel) : undefined;
  if (salesChannel === null) return { error: "Choose where the product should appear.", values };
  const hasSource = Object.values(source).some(Boolean);
  const product = parseMerchantFirstProduct({ ...details, salesChannel, ...(hasSource ? { supplier: { ...source, platform: source.platform || undefined, shipping: source.shipping || "0" } } : {}) });
  if (!product && hasSource && parseMerchantFirstProduct(details)) {
    return { error: "Enter a valid HTTPS supplier link and item cost. Use up to two decimal places for costs.", values };
  }
  if (!product) return { error: "Enter a product name, a positive price with no more than two decimal places, select a business category, market and fulfilment method, and keep any storefront category within 64 characters.", values };
  if (product.market === "NG") {
    const store = await session.runtime.readStore(session.token).catch(() => null);
    if (!store) return { error: "Couldn’t confirm the store’s selling market. Try again.", values };
    if (isHammyMerchantStore(store)) return { error: "Hammy Store sells in the United Kingdom only.", values };
  }

  let savedProduct: MerchantFirstProduct;
  try {
    if (requestId) {
      if (!await session.runtime.firstProduct.add(session.token, { requestId, product })) throw new Error("Draft save failed");
      savedProduct = product;
    } else {
      savedProduct = await session.runtime.firstProduct.create(session.token, product);
    }
  } catch {
    console.warn("merchant_first_product_save_unconfirmed");
    return { error: "We couldn’t confirm the save. Try again to check or save your draft.", values };
  }

  revalidatePath("/platform/app/workspace");
  revalidatePath("/platform/app/workspace/catalogue");
  revalidatePath("/platform/app/workspace/preview");
  if (returnToCatalogue) {
    redirect(`/platform/app/workspace/catalogue?saved=1&market=${savedProduct.market}`);
  }
  return { savedProduct };
}

type DescriptionState = { error?: string; saved?: boolean; description?: string };

export async function saveCatalogueDescription(id: string, _state: DescriptionState, data: FormData): Promise<DescriptionState> {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const description = field(data, "description", 1000);
  if (description.length > 1000) return { error: "Use 1,000 characters or fewer.", description };
  const videoUrl = data.has("videoUrl") ? field(data, "videoUrl", 500).trim() : undefined;
  if (videoUrl && !parseProductVideoLink(videoUrl)) return { error: "Enter a supported public social video link, or leave it blank.", description };
  const brand = data.has("brand") ? parseMerchantBrand(field(data, "brand", 80)) : undefined;
  if (brand === null) return { error: "Enter a brand name of up to 80 characters.", description };
  const sizes = data.getAll("variantSize");
  const stockValues = data.getAll("variantStock");
  const prices = data.getAll("variantPrice");
  const sizeNotes = data.getAll("variantNote");
  const variants = data.has("editVariants")
    ? parseMerchantVariants(data.getAll("variantSku").map((sku, index) => {
      const stock = stockValues[index];
      const price = prices[index];
      const sizeNote = sizeNotes[index];
      return { sku, size: sizes[index], stock: typeof stock === "string" && /^\d{1,6}$/.test(stock) ? Number(stock) : null,
        price: price === "" ? undefined : price, sizeNote: sizeNote === "" ? undefined : sizeNote };

    }))
    : undefined;
  if (variants === null) return { error: "Enter a unique size and SKU for each variant and a whole stock quantity from 0 to 999,999. Use a positive amount with up to two decimal places for a custom price. SKUs can use letters, numbers, dots, hyphens and underscores.", description };
  const rawChannel = data.get("salesChannel");
  const salesChannel = rawChannel === null ? undefined : parseMerchantSalesChannel(rawChannel);
  if (salesChannel === null) return { error: "Choose where the product should appear.", description };
  const rawCategory = data.get("category");
  const category = rawCategory === null ? undefined : parseMerchantCategory(rawCategory);
  if (category === null) return { error: "Enter a storefront category of up to 64 characters.", description };
  const source = {
    url: field(data, "supplierUrl", 500).trim(),
    company: field(data, "supplierCompany", 120),
    platform: field(data, "supplierPlatform", 16),
    variant: field(data, "supplierVariant", 120),
    itemCost: field(data, "supplierItemCost", 11),
    shipping: field(data, "supplierShipping", 11),
  };
  const supplier = Object.values(source).some(Boolean)
    ? parseSupplierSource({ ...source, platform: source.platform || undefined, shipping: source.shipping || "0" })
    : undefined;
  if (supplier === null) return { error: "Check the supplier URL, platform and costs.", description };
  try {
    if (!await session.runtime.firstProduct.describe(session.token, { id, description, category, ...(supplier ? { supplier } : {}), ...(videoUrl !== undefined ? { videoUrl } : {}), ...(brand !== undefined ? { brand } : {}), ...(salesChannel ? { salesChannel } : {}), ...(variants ? { variants } : {}) })) {
      return { error: "This draft is no longer available.", description };
    }
  } catch {
    return { error: "Could not save the product details. Try again.", description };
  }
  revalidatePath("/platform/app/workspace/catalogue");
  revalidatePath("/platform/app/workspace/preview");
  revalidatePath("/platform/app/workspace");
  if (salesChannel || variants) {
    const saved = (await session.runtime.firstProduct.list(session.token).catch(() => null))
      ?.find(product => product.id === id);
    if (salesChannel && (!saved || (saved.salesChannel ?? "storefront") !== salesChannel)) {
      return { error: "Could not confirm the sales channel. Check the draft’s current channel before trying again.", description };
    }
    if (variants && (!saved || JSON.stringify(saved.variants ?? []) !== JSON.stringify(variants))) {
      return { error: "Could not confirm the saved size variants. Check the draft before trying again.", description };
    }
  }
  return { saved: true, description: description.trim() };
}
