# Product Cleaning, Discovery Ranking & Pages Architecture

**Audience:** Engineering, Product, Merchant Experience teams  
**Status:** Open items completed (pages persistence + storefront rendering, editable preview, grounded rewrite, expanded ranking).  
**Last updated:** December 2026

## 1. Product Data Cleaning
- `lib/product-cleaning.ts` now includes:
  - `cleanProductTitle` / `cleanProductDescription`
  - `groundedRewrite` — rearranges existing facts only (never invents)
  - `completenessScore` — expanded signals (title, description, image, price, stock, category, lead time)
- Used on storefront cards and in Discovery

## 2. Discovery & Ranking
- Completeness score shown on every candidate
- Storefront preview of cleaned title + description
- “Show grounded rewrite” button (facts-only)
- Existing flags and duplicate detection preserved

## 3. Pages Creation & Publishing
- Custom Pages editor at `/admin/pages` with localStorage persistence + “New page”
- Published pages sync to temporary API (`/api/storefront/pages`)
- Public storefront renders them at `/{slug}` via `app/[slug]/page.tsx`
- Database table is the documented next step for other teams (in-memory API is temporary)

## 4. Notes for other teams
- All changes are additive
- Cleaning logic centralised
- Pages system is ready for a real `storefront_pages` table
- Grounded rewrite is intentionally non-inventive — safe to extend with LLM later behind the same review gate

## Completed
- Pages persistence (local + temporary API) and storefront rendering
- Grounded rewrite behind a review button
- Expanded completeness scoring
- Architecture documented

## Future (optional)
- Persist cleaned title/description as editable fields on approval
- Full database-backed pages
- LLM-powered grounded rewrite (still behind human review)
