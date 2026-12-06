# Team 3 — Storefront Redesign, Theme System, Monetisation & Supplier Integrations

**Status:** Proposed execution plan  
**Branch:** team3-storefront-redesign-and-integrations  
**Date:** 6 December 2026  
**Scope:** Customer-facing storefront (face of Zayvi), theme selection on registration, intelligence monetisation, Print-on-Demand pricing, helpful extras, and supplier/source integrations. Infrastructure (Terraform, migrations, AWS) is out of scope.

## Order of work

1. **Storefront redesign & theme foundations** (this document + visual direction)  
2. **Theme selection on merchant/user registration** (business-type templates)  
3. **Intelligence monetisation + POD as customer-priced offering**  
4. **Helpful extras** (shipping rates, email, analytics)  
5. **Supplier integration layer** (CJ adapter + additional sources)

Every change will be accompanied by before/after visual references and a matching markdown doc.

## Visual direction — before & after

### Before (current prototype)
- Stock landscape hero  
- Heavy preview banners  
- Inline styles, basic product cards  
- Limited market awareness in UI  

### After (target flagship — Editorial / premium retail)
- Product-focused hero  
- Clean typography, generous whitespace  
- Market switcher (GB/NG) prominent  
- Professional product cards with clear pricing  
- Industry-standard premium feel (Aesop / high-end Shopify editorial themes)  
- No unsupported claims  
- Theme tokens so merchants can switch families on registration  

Generated comparison images are available in the conversation for review. The flagship Zayvi store uses the `editorial` template family from `lib/storefront-theme.ts` as its default.

## Theme system alignment

Existing contracts already support:
- Template families: editorial, general-commerce, product-specification, grocery, home-furniture, wholesale  
- Palette and font presets  
- Section-based homepage  
- Validation in `validateStorefrontTheme`  

**Next steps:**
- Wire registration / store creation to let users pick a template family based on business type.  
- Render the storefront from theme config instead of hard-coded components.  
- Keep Zayvi’s own store on the premium editorial theme as the reference.  
- Document any new section types or token extensions.

## Intelligence monetisation

Selected intelligence capabilities can be offered as paid features to merchants:

| Feature | Monetisation model | Notes |
|---------|--------------------|-------|
| Product-market opportunity scoring | Subscription tier or credits | Already have assessment logic |
| Supplier reliability & evidence summaries | Included in Growth+ or per-report | Builds on existing evidence model |
| Landed-cost / contribution calculators | Core or premium | Deterministic, auditable |
| Demand / category insights | Credits or add-on | Later phase |
| POD product recommendations & pricing | Per-item or subscription | See below |

All scores remain explainable and gated; no auto-publication without human approval.

## Print-on-Demand / branding as customer-priced offering

POD (CJ’s own POD, Printful, Gelato, etc.) is treated as a **priced service to the merchant/customer**, not just a backend supplier.

- Merchant sees a clear price (setup + per-unit or subscription).  
- Products can be marked as POD with branding options (logo placement, packaging).  
- Integration adapter maps POD provider catalogue → Zayvi supplier feed format.  
- Admin review still required before publication.  
- Pricing snapshot includes POD cost + Zayvi margin.

Recommended providers to support via adapters:
- CJ Dropshipping (existing Team 2 work + POD)  
- Printful  
- Gelato  
- Optional: CustomCat, Printify  

## Helpful extras (to fix / add)

| Extra | Purpose | Priority | Approach |
|-------|---------|----------|----------|
| Shipping rates | Real ETAs & costs in cart | High | EasyPost / Shippo or market-local carriers; server-side quote |
| Transactional email | Order confirmations, supplier notifications | High | Resend or Postmark |
| Analytics events | Intelligence foundation | Medium | Server-side events; later dashboards |
| Payment polish | Market-specific completion | High | Finish existing Stripe / PayPal / Square / Kredal paths |

These sit on top of existing API contracts.

## Supplier / source integration roadmap

Existing foundation:
- Supplier Feed API (`POST /api/vendor-feed/v1/ingest`)  
- Inventory sync  
- Sourcing intelligence (own_stock vs supplier)  

**Phase A — CJ Dropshipping adapter** (complete Team 2 work)  
Map CJ API → feed format. Document credential handling and review flow.

**Phase B — Additional sources**
- Own stock / branded items (already modelled)  
- Printful / Gelato POD  
- Marketplace sales channels (Amazon SP-API, TikTok Shop, etc.) as order sources  
- Other dropship (Zendrop, Spocket) via same adapter pattern  

All integrations:
- Land in Product Discovery  
- Require admin review  
- Respect market scoping  
- Are documented with contracts, limits, and security notes  

## Documentation standard

Every deliverable includes:
- What changed  
- Why  
- Contracts / data model impact  
- Review / acceptance criteria  
- Before/after visuals where UI is affected  

## Immediate next actions

1. Review the visual direction (before/after images in chat).  
2. Confirm preferred first template families for registration.  
3. Approve starting with storefront redesign on this branch, then supplier adapters.  

This document will be updated as work progresses.
