# Product Cleaning, Discovery Ranking & Pages Architecture

**Audience:** Engineering, Product, Merchant Experience teams  
**Status:** First version implemented (title cleaning + image fallback). Full CMS and AI enrichment planned.  
**Last updated:** December 2026

## 1. Product Data Cleaning Pipeline

### Goal
Turn raw supplier titles and descriptions into clean, storefront-ready content without inventing facts.

### Current first version (implemented)
- `lib/product-cleaning.ts`
  - `cleanProductTitle()` — removes noise words, title-cases, truncates to ~65 chars
  - `cleanProductDescription()` — strips HTML, truncates
  - `hasValidImage()` + fallback UI in `ProductCard`
- Used on the public storefront product cards immediately

### Recommended full pipeline (for future)
1. **Ingest** — accept supplier data as-is, quarantine incomplete records
2. **Deterministic rules** (current) — whitespace, noise words, length, basic formatting
3. **AI enrichment** (planned) — grounded rewrite of titles/descriptions using only source attributes; flag missing fields
4. **Human review** — side-by-side original vs cleaned in Discovery UI before approval
5. **Publish** — store both original and cleaned versions for audit

## 2. Product Discovery & Ranking

### Current state
- Discovery candidates come from supplier feeds (JSON/CSV ingest)
- Status: `pending_review` → approve (creates catalogue product) or reject
- Quality flags and potential duplicate detection already exist
- No formal ranking score yet

### Proposed ranking signals (for future Discovery Ranking page)
- Completeness score (has image, short title, description, price, stock)
- Supplier reliability (verification status, historical fulfilment)
- Margin potential (unit cost vs suggested price)
- Market fit (UK/NG specific attributes)
- Demand signals (if available later)

### Recommended next step
Add a simple completeness score on the Discovery candidates list so reviewers see the highest-quality candidates first.

## 3. Pages Creation & Publishing (missing flow)

### Current state
- Static pages (About, Contact, Privacy, Shipping, Returns, FAQs) are hardcoded in `app/page.tsx` as a modal system
- No merchant-facing way to create or edit custom pages

### Proposed simple CMS flow (to implement next)
1. **Merchant workspace → Pages** section
2. List of pages: About, Contact, Shipping, Returns + custom pages
3. Simple editor: title, slug, rich text / markdown body, publish status
4. Pages render on the storefront at `/{slug}`
5. Basic formatting tools (headings, lists, links) — start with markdown or a lightweight editor

### Why this matters
Merchants need to publish trust pages (About, Contact, policies) without engineering help. This is a core part of the simple merchant setup flow.

## 4. Implementation notes for other teams

- Cleaning logic lives in `lib/product-cleaning.ts` so both storefront and admin can reuse it
- Always keep the original supplier text — never overwrite source data
- Image fallback is visual only; do not invent product images
- Any AI enrichment must be grounded and reviewable before publish
- Pages CMS should be tenant-aware once multi-tenancy is active

## Next recommended tickets
1. Use cleaning utilities inside Discovery approval flow (show cleaned preview)
2. Add completeness score to Discovery candidates list
3. Build minimal Pages editor in merchant workspace
4. Add grounded AI title/description rewrite behind a review toggle
