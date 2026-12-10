/**
 * Product feed (Google Merchant Center format, also read by Meta and TikTok catalogues).
 * Built only from products that are live and published, with a real https photo. Fields are a fixed
 * allow-list: no ratings, reviews, sales or scarcity claims. Cost and supplier data never reach here.
 */
import { formatDescriptionForFeed } from "./feed-text";
import { isPublicLiveProduct, productPagePath, type SeoProduct } from "./product";
import { marketCurrency, marketUrl, type SeoMarket } from "./site";

const esc = (value: string) =>
  value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const https = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
};

export type FeedItem = { id: string; title: string; description: string; link: string; image: string; extraImages: string[]; price: string };

export function feedItems(input: { origin: string; market: SeoMarket; products: SeoProduct[] }): FeedItem[] {
  const { origin, market } = input;
  return input.products.flatMap((product): FeedItem[] => {
    if (!isPublicLiveProduct(product, market)) return [];
    const image = https(product.image);
    if (!image) return [];
    const title = product.name.replace(/\s+/g, " ").trim().slice(0, 150);
    const description = formatDescriptionForFeed(product.longDesc || product.desc || "", title);
    const extra = (product.images ?? []).map(https).filter((v): v is string => !!v && v !== image).slice(0, 10);
    return [{
      id: product.canonicalCode?.trim() || product.id,
      title,
      description,
      link: marketUrl(origin, productPagePath(product.id), market),
      image,
      extraImages: extra,
      price: `${product.price.toFixed(2)} ${marketCurrency(market)}`,
    }];
  });
}

/**
 * Plain-language reasons a product is not in the feed for a market. Empty when it is. Uses the same
 * rules as feedItems (isPublicLiveProduct and a real https photo), so the Products page cannot
 * disagree with the download. Tests keep the two in step.
 */
export function feedBlockers(product: SeoProduct, market: SeoMarket): string[] {
  const reasons: string[] = [];
  if (!product.id || !product.name?.trim()) reasons.push("no name");
  if (product.status !== "active" || product.lifecycleStatus !== "active") reasons.push("not active");
  if (product.publicationStatus !== "published") reasons.push("not published");
  if (product.availabilityStatus !== "available") reasons.push("not marked available");
  if (!Number.isFinite(product.price) || product.price <= 0) reasons.push("no price");
  if (product.marketCode && product.marketCode !== market) reasons.push("different market");
  if (product.currency && product.currency !== marketCurrency(market)) reasons.push("wrong currency");
  if (!https(product.image)) reasons.push("no photo the shop can show");
  return reasons;
}

export function buildProductFeedXml(input: { origin: string; market: SeoMarket; products: SeoProduct[] }): string {
  const items = feedItems(input);
  const body = items.map((item) => [
    "    <item>",
    `      <g:id>${esc(item.id)}</g:id>`,
    `      <g:title>${esc(item.title)}</g:title>`,
    `      <g:description>${esc(item.description)}</g:description>`,
    `      <g:link>${esc(item.link)}</g:link>`,
    `      <g:image_link>${esc(item.image)}</g:image_link>`,
    ...item.extraImages.map((url) => `      <g:additional_image_link>${esc(url)}</g:additional_image_link>`),
    "      <g:availability>in stock</g:availability>",
    `      <g:price>${esc(item.price)}</g:price>`,
    "      <g:condition>new</g:condition>",
    "      <g:identifier_exists>no</g:identifier_exists>",
    "    </item>",
  ].join("\n")).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>ZAYVI (${esc(input.market)})</title>
    <link>${esc(input.origin)}</link>
    <description>ZAYVI product feed</description>
${body}
  </channel>
</rss>
`;
}
