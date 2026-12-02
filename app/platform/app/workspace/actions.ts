"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { parseMerchantFirstProduct, type MerchantFirstProduct } from "@/lib/merchant-first-product";
import { getMerchantPreviewSession } from "../merchant-session";

type SaveState = {
  error?: string;
  values?: Record<keyof MerchantFirstProduct, string>;
  savedProduct?: MerchantFirstProduct;
};

function field(data: FormData, name: keyof MerchantFirstProduct, maxLength: number) {
  const value = data.get(name);
  return typeof value === "string" ? value.slice(0, maxLength + 1) : "";
}

async function saveProduct(data: FormData, draft: boolean): Promise<SaveState> {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const values = {
    name: field(data, "name", 120),
    description: field(data, "description", 1000),
    industry: field(data, "industry", 64),
    market: field(data, "market", 2),
    fulfilment: field(data, "fulfilment", 24),
    price: field(data, "price", 11),
  };
  const product = parseMerchantFirstProduct(values);
  if (!product) return { error: "Enter a product name, a positive price with no more than two decimal places, and select a category, market and fulfilment method.", values };

  let savedProduct: MerchantFirstProduct;
  try {
    if (draft) {
      const key = data.get("draftKey");
      if (typeof key !== "string" || !await session.runtime.firstProduct.read(session.token)) {
        return { error: "Save your first product from store setup before adding another.", values };
      }
      savedProduct = await session.runtime.firstProduct.createDraft(session.token, product, key);
    } else {
      savedProduct = await session.runtime.firstProduct.create(session.token, product);
    }
  } catch {
    console.warn("merchant_first_product_save_unconfirmed");
    return { error: "We couldn’t confirm the save. Try again to check or save your draft.", values };
  }

  revalidatePath("/platform/app/workspace");
  if (draft) redirect("/platform/app/workspace/catalogue?saved=1");
  return { savedProduct };
}


export async function saveFirstProduct(_state: SaveState, data: FormData): Promise<SaveState> {
  return saveProduct(data, false);
}

export async function saveAnotherProduct(_state: SaveState, data: FormData): Promise<SaveState> {
  return saveProduct(data, true);
}
