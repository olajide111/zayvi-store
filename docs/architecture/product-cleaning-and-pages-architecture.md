# Product Cleaning, Discovery Ranking & Pages Architecture

**Audience:** Engineering, Product, Merchant Experience teams  
**Status:** First version + next steps implemented (cleaning on storefront, completeness + preview in Discovery, minimal Pages editor).  
**Last updated:** December 2026

## 1. Product Data Cleaning Pipeline

### Goal
Turn raw supplier titles and descriptions into clean, storefront-ready content without inventing facts.

### Current implementation
- `lib/product-cleaning.ts` — deterministic utilities (`cleanProductTitle`, `cleanProductDescription`, `hasValidImage`)
- Used on public storefront product cards
- Used in Discovery candidate list for live "Storefront preview" + completeness score

### Recommended full pipeline
1. Ingest — accept as-is, quarantine incomplete records
2. Deterministic rules (current)
3. AI enrichment (planned, grounded, reviewable)
4. Human review (now partially visible in Discovery)
5. Publish — keep original + cleaned versions

## 2. Product Discovery & Ranking

### Current improvements
- Completeness score (0–100) shown on each candidate
- Cleaned title + short description preview so reviewers see how it will appear
- Existing quality flags and duplicate detection preserved

### Ranking signals already usable
- Completeness (title, description, image, price, stock)
- Potential for future: supplier reliability, margin, market fit

## 3. Pages Creation & Publishing

### Current state
- Minimal Custom Pages page at `/admin/pages`
- Session-only editor for About / Contact (title, slug, body, draft/publish)
- Dashboard navigation now links to it (Custom Pages and Page Builder)
- Storefront still uses hardcoded modal pages; this is the merchant-facing starting point

### Next for Pages
- Persist pages in the database
- Render published pages on the public storefront at `/{slug}`
- Add basic formatting (markdown or lightweight rich text)
- Seed standard pages (Privacy, Shipping, Returns)

## 4. Notes for other teams
- All changes are additive
- Cleaning logic is centralised in `lib/product-cleaning.ts`
- Pages editor is new and does not overwrite existing storefront page handling
- Document any further ranking rules or CMS fields here so teams stay aligned

## Next recommended tickets
1. Persist custom pages to the database and render them on the storefront
2. Surface cleaned title/description as editable fields on approval
3. Add grounded AI rewrite behind a review toggle
4. Expand completeness score with more signals
