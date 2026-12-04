/**
 * Pure SEO helpers: which origin is public, which paths are private, canonical
 * URLs, hreflang alternates and the robots (index / noindex) decision.
 *
 * Everything here fails closed. If we are not certain a page is public, live
 * and meant for search engines, it is NOT indexed.
 */
import { marketDetails } from "../storefront-market";

export type SeoMarket = "GB" | "NG";

/** Language-region tags search engines expect, one per market. */
export const HREFLANG: Record<SeoMarket, string> = { GB: "en-GB", NG: "en-NG" };

export const DEFAULT_SITE_ORIGIN = "https://zayvi.store";

/**
 * Path prefixes that must never be listed or crawled: back office, APIs,
 * vendor and merchant areas, checkout and payment flows, and any
 * preview / draft / test / sandbox route.
 */
export const PRIVATE_PATH_PREFIXES: readonly string[] = [
  "/admin",
  "/api",
  "/platform",
  "/vendor",
  "/merchant",
  "/owner",
  "/login",
  "/account",
  "/checkout",
  "/success",
  "/storefront",
  "/preview",
  "/draft",
  "/test",
  "/sandbox",
  "/developers",
];

const PRIVATE_SEGMENTS = new Set([
  "admin", "api", "preview", "draft", "drafts", "test", "test-checkout", "sandbox", "login", "owner",
]);

/** True when a path (with or without query string) is private or non-live. */
export function isPrivatePath(path: string): boolean {
  const clean = path.split("?")[0].split("#")[0].toLowerCase();
  if (PRIVATE_PATH_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`))) return true;
  return clean.split("/").some((segment) => PRIVATE_SEGMENTS.has(segment));
}

const BLOCKED_HOST_SUFFIXES = [
  ".vercel.app", ".vercel.sh", ".amazoncognito.com", ".amazonaws.com", ".cloudfront.net", ".localhost", ".local",
];

/**
 * The public origin to put in sitemaps and canonicals. Returns null when the
 * configured value is not a clean public https origin (preview deployments,
 * merchant preview origins, localhost, paths, credentials).
 */
export function resolveSiteOrigin(env: Record<string, string | undefined>): string | null {
  const raw = (env.ZAYVI_SITE_URL ?? DEFAULT_SITE_ORIGIN).trim();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (url.pathname !== "/" || url.search || url.hash) return null;
  if (!host.includes(".") || host === "localhost") return null;
  if (BLOCKED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) return null;
  return url.origin;
}

/**
 * Search indexing is allowed only on the real production deployment AND when
 * the owner has switched it on (ZAYVI_SEO_INDEXING=enabled). Preview, local and
 * production-before-launch are all noindex.
 */
export function indexingAllowed(env: Record<string, string | undefined>): boolean {
  return env.VERCEL_ENV === "production" && env.ZAYVI_SEO_INDEXING === "enabled" && resolveSiteOrigin(env) !== null;
}

export type RobotsDirective = { index: boolean; follow: boolean };

/** Per-page robots meta. Private paths and non-indexing environments are noindex. */
export function robotsDirective(input: { path: string; indexing: boolean }): RobotsDirective {
  const open = input.indexing && !isPrivatePath(input.path);
  return { index: open, follow: open };
}

/** Public URL for a storefront path in a market, e.g. /product/p1?market=GB. */
export function marketUrl(origin: string, path: string, market: SeoMarket): string {
  const url = new URL(path, origin);
  url.searchParams.set("market", market);
  return url.toString();
}

/**
 * hreflang alternates for a page that exists in the given markets. Includes
 * x-default pointing at the default market. Needs at least one market.
 * `paths` maps each market to that market's path for the page (product ids
 * may differ per market).
 */
export function hreflangAlternates(
  origin: string,
  paths: Partial<Record<SeoMarket, string>>,
  defaultMarket: SeoMarket,
): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const market of ["GB", "NG"] as const) {
    const path = paths[market];
    if (path !== undefined) languages[HREFLANG[market]] = marketUrl(origin, path, market);
  }
  const fallback = paths[defaultMarket] !== undefined ? defaultMarket : (Object.keys(paths)[0] as SeoMarket | undefined);
  if (fallback && paths[fallback] !== undefined) languages["x-default"] = marketUrl(origin, paths[fallback] as string, fallback);
  return languages;
}

export function marketCurrency(market: SeoMarket): string {
  return marketDetails[market].currency;
}

/** Escapes JSON for safe use inside an inline <script type="application/ld+json">. */
export function safeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .split(String.fromCharCode(0x2028)).join("\\u2028")
    .split(String.fromCharCode(0x2029)).join("\\u2029");
}
