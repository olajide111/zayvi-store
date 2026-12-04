# Collection page SEO (4 December 2026)

**In plain words.** Collection pages are the "Shoes", "Bags" style pages that list a group of products. They are good for search traffic, but only if each page really lists live products. This work is the search-engine rules for them, ready for when Team One builds the public pages. **Nothing is switched on:** no page imports it yet, and search indexing stays OFF unless `ZAYVI_SEO_INDEXING=enabled`.

## What it does
- A collection counts as public only if it has at least one live, published product in that market. Empty or thin pages are marked noindex and left out of the sitemap.
- The page's structured data lists only live products (maximum 50), with no ratings, review counts or scarcity claims.
- The collection's address (`slug`) must be plain lowercase letters, digits and hyphens, so it can never point at an admin or checkout route.
- The same collection in the UK and Nigeria markets is linked with hreflang when it has the same slug in both.
- The sitemap accepts an optional `collections` input. Without it nothing changes.

## For Team One (when the public pages exist)
1. Public path is `/collections/<slug>`. Keep the Preview-only merchant pages (`/platform/app/workspace/preview/collections/...`) noindex, as they are today.
2. Use `buildCollectionMetadata` in `generateMetadata` and print `buildCollectionJsonLd` through `safeJsonLd`, as the product page does.
3. Pass the collections and their products into `buildSitemapEntries` in `app/sitemap.ts`.
4. Slugs: your Preview scheme (readable name plus a short hash) already fits the rule. Keep it stable, because changing a slug breaks the address.

## Files
`lib/seo/collection.ts`, one small addition to `lib/seo/sitemap.ts`, `tests/seo-collection.test.ts` (6 tests).

## Limits
Collections are grouped by the caller; the product list has no category field yet, so grouping logic is Team One's. Not tested against a real page.
