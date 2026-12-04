# Search traffic basics and the cost view (package: seo-cost)

Branch: `team2/seo-cost`. Written for the owner first, Team One second.

## Part A. Search traffic basics

### What it does, in plain words
- Tells Google which pages it may list: the home page for each market and each live product page. Nothing else.
- Tells Google what each product is (name, picture, price, currency, in stock) so listings can show a price. It never shows star ratings, review counts, "only 2 left" or "bestseller" claims, because we have none that are real.
- Says which page is the main version (canonical address) and that the UK page (`en-GB`) and Nigeria page (`en-NG`) are the same product for different countries (hreflang).
- Keeps private and unfinished pages out: admin, API, vendor, platform, checkout, success, preview, draft, test and sandbox pages are blocked in `robots.txt`, left out of the sitemap, and marked `noindex`.

### Safe by default (important)
Search engines are switched OFF until you decide. Pages are only indexable when BOTH are true:
1. the site is the real production deployment, and
2. someone sets the environment variable `ZAYVI_SEO_INDEXING=enabled` (Team One does this at launch; Team Two did not touch any environment variable).

Until then every page says `noindex` and `robots.txt` says "keep out of everything". The public address defaults to `https://zayvi.store`; `ZAYVI_SITE_URL` can override it. Preview addresses (`*.vercel.app`), Cognito login addresses, localhost and non-https addresses are refused as the public address.

### Files
- `lib/seo/site.ts`: private paths, public address check, canonical and hreflang links, noindex decision, safe JSON-LD escaping.
- `lib/seo/product.ts`: which products count as live, product structured data, product page metadata.
- `lib/seo/sitemap.ts`: sitemap and robots builders.
- `lib/seo/catalogue-loader.ts`: reads the catalogue from Zayvi's own API (server only), copies only the fields SEO needs.
- New: `app/robots.ts`, `app/sitemap.ts`, `components/seo/JsonLd.tsx`.
- Tests: `tests/seo-product.test.ts`, `tests/seo-sitemap.test.ts`.

### Existing Team One files edited (minimal)
- `app/layout.tsx`: added `metadataBase` and a site-wide `robots` setting (noindex unless indexing is on).
- `app/product/[id]/page.tsx`: added `generateMetadata` (canonical, hreflang, Open Graph, robots) and the product structured data. The page itself still renders `ProductDetails` exactly as before.
- `scripts/test-store-access.mjs`: registered the four new test files.

### Rules the code enforces (and tests prove)
- A product is described only if it is `active`, `published`, `available`, has a real positive price, and matches the market and its currency.
- Price and currency come from the market (GBP for GB, NGN for NG). A product with the wrong currency produces nothing.
- Structured data is built from a fixed list of fields, so a rating or review field added to the data later cannot leak out.
- "In stock" is only stated for `available`. `limited_stock` and unknown statuses state nothing (no scarcity claims).

### Limits and decisions needed
- There are no collection or category pages yet, so none are listed. Add them when they exist.
- Product pages load their details in the browser, so Google may see the structured data and title first. Server-rendering the product body is a Team One decision.
- Markets are told apart by `?market=GB` / `?market=NG`. Separate paths or subdomains per market would be stronger for search; that is a bigger change.
- `robots.txt` blocks crawling, but `noindex` only works if a page can be crawled. Admin pages are protected by login instead. Pages under `/admin`, `/platform` and `/vendor` inherit the layout's setting once indexing is on, so Team One should add `noindex` in those layouts.
- Could not run `next build` here (Google Fonts unreachable). Type-check and tests pass; CI will build.

## Part B. Cost view

### What it is
`lib/cost/` is a calculator, not a billing connection. It does not call AWS or any billing service and holds no real prices. You (or Team One) type in prices and expected usage; it returns:
- monthly cost of each service (hosting, database, email, domain, monitoring, image processing, AI/API usage) and payment fees,
- running cost per order for the UK (GBP) and Nigeria (NGN),
- break-even orders per month for each market,
- which services are over the budget you set.

Anything left blank is shown as "owner to fill" in `missingInputs`. It is never treated as "free".

### How to use
Copy `COST_INPUT_TEMPLATE` from `lib/cost/template.ts`, fill in the numbers, then call `computeCostModel(input)` (`lib/cost/model.ts`). Payment-fee maths is in `lib/cost/payment-fees.ts` (`calculatePaymentFee`, `monthlyPaymentFees`); provider templates for Stripe, PayPal, Square and a Nigerian processor exist with blank rates. There is no screen for it yet; it can feed an admin page later.

How break-even is worked out: each order earns (average order value, less the product cost share, less delivery/other cost, less payment fee, less per-order service cost). Fixed monthly costs divided by that is the number of orders needed. If an order earns nothing or less, the model says so instead of giving a number.

### What the owner or Team One must supply
1. Exchange rates: GBP per USD, NGN per GBP (source: your bank or a rate site on the day).
2. Hosting plan for the website and what it costs per month (Vercel plan; check seats and commercial-use terms).
3. Preview database: the repo currently defaults to a `db.t4g.micro` RDS instance (about 1 GiB memory), 20 GB storage, single zone (`infra/terraform/main.tf`). The CloudWatch "low memory" alarm fires when free memory drops below 128 MiB (`infra/terraform/monitoring.tf`). Needed: the monthly price of that instance plus storage and backups in the London region, from the AWS pricing calculator or the AWS bill. Also whether the preview database must run all month or can be stopped when idle.
4. Live database: size, and whether a second copy in another zone is wanted (this roughly doubles the instance cost).
5. Backend functions and API: expected requests per month (usually small).
6. Email provider and monthly email volume (order confirmations, receipts).
7. Domain: yearly price divided by 12, and DNS hosting if charged.
8. Monitoring: CloudWatch alarms and logs, plus any error-tracking tool.
9. Image storage and resizing: images per product, new orders per month.
10. AI/API usage: calls per month and the provider's price per call or per million tokens.
11. Payment provider rates for each market (percentage, flat fee, cross-border extra, any cap) from the provider's own pricing page or your signed contract.
12. Orders per month, average order value, product cost share and delivery cost per order, for each market.
13. A monthly budget per service, and an overall budget.

### Cheapest sensible options to review
All prices below are approximate recollections and may be out of date. Verify each on the provider's own pricing page before using it.
- Website hosting: a free or hobby plan is usually for non-commercial use only; a paid team plan is typically around US$20 per seat per month (verify at vercel.com/pricing). Compare with a single small container host if the bill grows.
- Database: the smallest burstable RDS instance (the current default) is the cheapest AWS option. Check Free Tier eligibility on the account, whether Single-AZ is acceptable for preview, and stopping the preview database when idle (AWS restarts stopped instances after 7 days). A hosted Postgres with a free tier is an alternative worth pricing for preview only. Verify at aws.amazon.com/rds/pricing and the AWS pricing calculator.
- Email: Amazon SES is typically about US$0.10 per 1,000 emails; several providers have free tiers of a few thousand emails a month (verify each).
- Domain: yearly price varies by ending; renew at the registrar's renewal price, not the first-year offer.
- Payments: UK card fees from major providers are commonly quoted in the 1.4% to 3% range plus about 20p to 30p per payment, with extra for non-UK cards and currency conversion (verify at each provider). For Nigeria, local processors such as Paystack or Flutterwave quote local-card rates of roughly 1.4% to 1.5% with a small flat fee and a cap (verify; Team One has not chosen one).
- Monitoring: keep the three database alarms; log retention is the part that quietly grows, so set a short retention (30 days) on preview logs.
- Images: resize once on upload and serve through the existing hosting image handling rather than adding a paid image service.
- AI/API usage: set a hard monthly spending cap with the provider before any automated sourcing or content job runs.

### Risks
- Figures in the model are only as good as the inputs; a stale exchange rate shifts NGN results.
- Shared costs are split by share of orders. With zero orders they split evenly across enabled markets.
- This is planning arithmetic. It is not tax, accounting or financial advice.
