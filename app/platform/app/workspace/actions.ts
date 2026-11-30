"use server";

import { redirect } from "next/navigation";
import { parseMerchantFirstProduct, type MerchantFirstProduct } from "@/lib/merchant-first-product";
import { getMerchantPreviewSession } from "../merchant-session";

export async function saveFirstProduct(
  _state: { error: string; values?: MerchantFirstProduct }, data: FormData,
): Promise<{ error: string; values?: MerchantFirstProduct }> {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect("/platform/app/onboarding");

  const product = parseMerchantFirstProduct({
    name: data.get("name"), description: data.get("description"),
    industry: data.get("industry"), market: data.get("market"),
    fulfilment: data.get("fulfilment"), price: data.get("price"),
  });
  if (!product) return { error: "Check the product name, price, category and market, then try again." };

  try {
    await session.runtime.firstProduct.create(session.token, product);
  } catch {
    return { error: "We couldn’t confirm the save. Try again. This will create at most one first product for your store.", values: product };
  }
  redirect("/platform/app/workspace#first-product");
}
