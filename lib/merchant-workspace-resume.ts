import { merchantOrderReference, merchantOrdersPath, testOrderTrackingPath } from "./merchant-order-links";
import { testOrderReference } from "./merchant-test-return";
import { parseMerchantVariantSku } from "./merchant-variants";
import { hammyMerchantCataloguePath } from "./hammy-merchant-catalogue";
import { parseMerchantCheckoutProduct, parseHammySquareVariant } from "./merchant-square-quote";

const workspace = "/platform/app/workspace";
const orders = workspace + "/orders";
const preview = workspace + "/preview";
const checkout = workspace + "/checkout";
const collection = /^\/platform\/app\/workspace\/preview\/collections\/[a-z0-9-]{1,160}(?:\?market=(?:GB|NG))?$/;
const marketplaceCheckout = /^\/platform\/app\/workspace\/checkout\?market=(?:GB|NG)&product=[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}&channel=marketplace(?:&variant=[A-Za-z0-9][A-Za-z0-9._-]{0,47})?$/i;
const storefrontCheckout = /^\/platform\/app\/workspace\/checkout\?market=(GB|NG)(?:&product=([a-zA-Z0-9-]+)(&hammy=1)?(?:&variant=([A-Za-z0-9._-]+))?)?$/;

export function merchantWorkspaceResume(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 256 || /\s/.test(value)) return;
  if (value === orders || value === orders + "?view=test" || value === hammyMerchantCataloguePath || value === checkout ||
      value === preview || value === preview + "?market=GB" || value === preview + "?market=NG" ||
      value === preview + "?shop=collections" || value === preview + "?market=GB&shop=collections" ||
      value === preview + "?market=NG&shop=collections" || collection.test(value) || marketplaceCheckout.test(value)) return value;

  if (value.startsWith(merchantOrdersPath + "/")) {
    try {
      const reference = decodeURIComponent(value.slice(merchantOrdersPath.length + 1));
      if (merchantOrderReference(reference) && value === merchantOrdersPath + "/" + encodeURIComponent(reference)) return value;
    } catch { return undefined; }
  }
  if (value.startsWith(testOrderTrackingPath + "/") && testOrderReference(value.slice(testOrderTrackingPath.length + 1))) return value;
  const selected = storefrontCheckout.exec(value);
  if (!selected) return;
  const [, market, product, hammy, variant] = selected;
  if (product && !parseMerchantCheckoutProduct(product)) return;
  if (hammy && market !== "GB") return;
  if (variant && !(hammy ? parseHammySquareVariant(variant) : parseMerchantVariantSku(variant))) return;
  return value;
}

export function merchantPreviewDestination(slug: string | undefined, market: unknown, shop?: unknown) {
  const path = slug ? preview + "/collections/" + slug : preview;
  const params = new URLSearchParams();
  if (market === "GB" || market === "NG") params.set("market", market);
  if (!slug && shop === "collections") params.set("shop", shop);
  return merchantWorkspaceResume(params.size ? path + "?" + params : path) ?? preview;
}

export function merchantCheckoutDestination(market: unknown, product: unknown, hammy?: unknown, variant?: unknown) {
  const params = new URLSearchParams();
  if (market === "GB" || market === "NG") params.set("market", market);
  const productId = parseMerchantCheckoutProduct(product);
  if (productId && params.has("market")) {
    params.set("product", productId);
    if (market === "GB" && hammy === "1") {
      params.set("hammy", "1");
    }
    const validVariant = params.has("hammy") ? parseHammySquareVariant(variant) : parseMerchantVariantSku(variant);
    if (validVariant) params.set("variant", validVariant);
  }
  return params.size ? checkout + "?" + params : checkout;
}

export function merchantWorkspaceSignIn(destination: string) {
  return "/platform/app/onboarding?" + new URLSearchParams({ resume: destination });
}
