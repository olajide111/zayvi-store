# Source connections (CJ Dropshipping and where else products could come from)

**Status:** built, switched off until the owner adds a CJ key. Admin → Product discovery → **Source connections** (`/admin/discovery/connections`). Nothing here publishes a product.

## For the owner, in plain language

### What it does
1. You type search words (for example "travel bottle"), pick the UK or Nigeria, and type today's exchange rate for one US dollar.
2. **Preview from CJ** shows what CJ has: price in dollars, the cost in pounds or naira, stock and delivery days. Nothing is saved.
3. **Send these to the review queue** saves the products as "pending review" on the existing Product discovery page. You approve each one there with your own customer price, exactly as before. Approval still creates a catalogue product in pending-review state, never a published one.

Why the exchange rate is typed by you: CJ prices are in US dollars, but the backend only accepts a verified supplier's own currency (GBP for the UK, NGN for Nigeria). The rate is saved on every product, so you can see later what was used.

What the cost leaves out: shipping, tax, payment fees and returns. Use **Cost and profit** to turn a cost into a safe customer price.

### What you need to do (only you can)
1. **Create a CJ Dropshipping account** at <https://cjdropshipping.com> and sign in.
2. **Get an API key** in your CJ account (its API / authorization section). CJ's own guide is linked from <https://developers.cjdropshipping.com/en/api/api2/api/auth.html>. Keep the key private.
3. **Add the key to Vercel** as `ZAYVI_CJ_API_KEY`, for the Preview environment first. Mark it sensitive. Without it the page says "Not connected: key missing" and no request is made to CJ.
4. **Create a supplier** in Admin → Suppliers called, for example, "CJ Dropshipping UK" (market UK) and verify it. Repeat for Nigeria if you want naira costs. The backend refuses feeds from suppliers that are not verified and active.
5. Try one small search and send a few products to the queue.

### Sources and channels, as the official sites said on 4 December 2026
| Name | What we found | Built? |
|---|---|---|
| CJ Dropshipping | Product list, product details and stock endpoints, token sign-in, prices in USD, stock by country, delivery days. Limits: one call per second. | Yes, needs your key |
| eBay | Free developer account and licence agreement. Whether sold-item data is open to new accounts was not confirmed. | No |
| Amazon | The older product API is deprecated and replaced by the Creators API. Eligibility was not confirmed. | No |
| AliExpress | Access rules were not confirmed. | No |
| TikTok Shop | The UK is on the list of selling countries. Nigeria is not. | No |
| Vinted | API for selected Pro sellers of second-hand luxury and designer fashion only. | No |
| Facebook Marketplace / Instagram | Listing API for eligible partners only. | No |
| Jumia | Vendor Center API manages products, orders and stock. Nigeria coverage not confirmed. | No |

Sources: [CJ sign-in](https://developers.cjdropshipping.com/en/api/api2/api/auth.html), [CJ products](https://developers.cjdropshipping.com/en/api/api2/api/product.html), [Vinted Pro integrations](https://vinted.co.uk/pro/integrations), [Jumia Vendor Center API](https://vendor.jumia.com/en/api-setting-on-vendor-center/), [Facebook Marketplace partnerships](https://developers.facebook.com/docs/marketplace/partnerships/), [Amazon Creators API notice](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/paapiv5-deprecation), [TikTok Shop countries](https://www.photonpay.com/hk/blog/article/tiktok-shop-available-countries).

Marketplace data and supplier data have terms. Before storing or reusing any of it, read the source's terms. This build stores only CJ product data an admin chose to import, for internal review.

## Developer notes
| Piece | File |
|---|---|
| CJ client (token, search, mapping) | `lib/discovery/live/cj.ts` |
| Request checks (pure) | `lib/discovery/live/cj-request.ts` |
| Admin-only route (`GET` status, `POST` preview or import) | `app/api/admin/discovery/connectors/cj/route.ts` |
| Page and view | `app/admin/discovery/connections/page.tsx`, `components/admin/SourceConnectionsView.tsx` |
| Tests | `tests/discovery-cj-connector.test.ts` (store-access runner), `tests/source-connections-page.test.tsx` (storefront runner) |

- **Flow:** the browser sends only search words, market, rate and supplier id. For an import the server asks CJ again, maps the products and calls the existing `/supplier-feed/ingest` with `sourceType: "connector"`. The browser never supplies product data.
- **Mapping:** `id` to external id, `nameEn` to name, `sku`, `bigImage` (https only), category from `twoCategoryName` then `oneCategoryName`, `warehouseInventoryNum` to stock (0 is out of stock, missing is unknown), `deliveryCycle` to lead-time days. A price or day range uses the higher end. A product without id, name or price is skipped and counted, never filled in.
- **Auth and limits:** `POST /authentication/getAccessToken` with the key, then `CJ-Access-Token` on `GET /product/listV2`. CJ allows one call per second, so the search waits 1.1 seconds after the token call. Up to 100 products per page, and the backend accepts up to 100 per batch.
- **Secrets:** `ZAYVI_CJ_API_KEY` is read only after the admin login check. It and the token are never returned, logged or placed in an error message (tested).
- **Backend rules it relies on:** supplier must be verified and active, currency must match the supplier's market, same payload twice is detected by checksum.
- **No new migration, Lambda or AWS change.** The page works on Preview as soon as the key and a verified supplier exist.

## In-country stock (UK / Nigeria): not available through CJ's search

The tick-box "Only products CJ holds in stock in the UK" was **removed on 4 Dec 2026**. The **Check the in-stock filter** button tried seven ways of asking (`countryCode`, `isWarehouse`, `verifiedWarehouse`, a minimum stock) with "bottle" and six other common words. Every UK variant returned 0 products, while no filter returned 76 and the US control returned 9. CJ lists a GB warehouse for the account but its search does not return products for it. The page now says results may ship from China; check delivery time on CJ before approving. The check button stays in case CJ changes this. Ask CJ support whether UK-warehouse products can be listed through the API.

## "Listed by sellers" (popularity hint, not sales)
CJ's search returns `listedNum`: how many times sellers have listed a product on CJ. The preview now shows it as **Listed by sellers**, and a tick-box **Show the products other sellers list most first** asks CJ to sort that way (`orderBy=1`). A high number means many sellers already chose it; it does **not** say how many were sold, and CJ gives no sales figure through this search. It is shown in the preview only: it is not added to the record sent to the review queue (the backend record has no field for it) and it does not feed the ranking score, which only accepts real sales rank or stated weekly units. Feeding it into the score would need a backend field and a clearly labelled "listing count" factor; ask Ola before building that.

## Not built yet
- Demand data (eBay, Amazon, Google trends or own sales per product) so scores can be complete.
- Per-market cost settings (shipping, payment fee rate, saved exchange rate) feeding the ranking margin.
- Scheduled re-imports to keep stock fresh, and a stock-freshness warning.
- Product feed export for Facebook, Instagram, TikTok and Google, and any live selling-channel connection.
- Order forwarding to CJ (placing the supplier order when a customer buys).

## Scheduled CJ re-import (off until the owner switches it on)

`GET /api/cron/cj-reimport` is called once a day by Vercel Cron (`vercel.json`, 05:17 UTC). Vercel only runs crons on the **production** deployment, so nothing runs until this reaches `main`.

It does nothing until all three are set on the production environment:

| Name | What it is |
| --- | --- |
| `CRON_SECRET` | A long random value. Vercel sends it as `Authorization: Bearer …`. Without it the route answers 503. |
| `ZAYVI_CJ_API_KEY` | The CJ key already used by the admin screen. |
| `ZAYVI_CJ_SCHEDULE` | One JSON value with the search (see below). |

```json
{"keyword":"water bottle","market":"GB","usdRate":0.79,"rateDate":"2026-12-05",
 "supplierId":"<verified supplier uuid>","size":20,"pages":2,"stockedInMarket":true,"apply":false}
```

- **Looks first.** `apply` defaults to false: the run asks CJ and reports counts only (`found`, `importable`, `skipped`). Set `"apply": true` only after you have seen sensible counts.
- **Review queue only.** With `apply` true it sends products to the same review queue as the admin screen. Nothing is published, nothing is ordered from CJ, no money moves. The queue updates a product by its CJ id, so repeat runs do not duplicate, and a product you already approved stays approved.
- **Rate guard.** The exchange rate is typed by hand, so `rateDate` is required and the run refuses a rate older than 14 days. Update `usdRate` and `rateDate` together.
- **Small and cheap.** At most 3 pages of up to 100 products per run, once a day (fits Vercel's free plan).
- **Safe output.** The response carries counts only. The CJ key and the secret are never returned or logged. A wrong or missing secret gets 401 and never reaches CJ.
- **Team One / owner:** set the three values in Vercel Production; Team Two does not read or set environment values. Cost settings stay in the browser and are not used here.
