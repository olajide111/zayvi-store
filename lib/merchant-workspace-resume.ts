const workspace = "/platform/app/workspace";
const orders = workspace + "/orders";
const preview = workspace + "/preview";
const collection = /^\/platform\/app\/workspace\/preview\/collections\/[a-z0-9-]{1,160}(?:\?market=(?:GB|NG))?$/;

export function merchantWorkspaceResume(value: unknown): string | undefined {
  if (typeof value !== "string" || /\s/.test(value)) return;
  if (value === orders || value === orders + "?view=test" || value === hammyMerchantCataloguePath ||
      value === preview || value === preview + "?market=GB" || value === preview + "?market=NG" ||
      collection.test(value)) return value;
}

export function merchantPreviewDestination(slug: string | undefined, market: unknown) {
  const path = slug ? preview + "/collections/" + slug : preview;
  return merchantWorkspaceResume(path + (market === "GB" || market === "NG" ? "?market=" + market : "")) ?? preview;
}

export function merchantWorkspaceSignIn(destination: string) {
  return "/platform/app/onboarding?" + new URLSearchParams({ resume: destination });
}
import { hammyMerchantCataloguePath } from "./hammy-merchant-catalogue";

