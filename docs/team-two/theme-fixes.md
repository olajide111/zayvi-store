# Storefront theme fixes

Package: `theme-fixes` (Team Two). A plain-language note for the owner and Team One.

## What this is

The theme acceptance suite (`docs/team-two/theme-acceptance.md`) found real problems shoppers would see. This package fixes them. **Result: all 31 themes now pass every check** in `tests/theme-real-data-acceptance.test.tsx` (before: 0 of 31). The list of known failures in that test is now empty, so every check runs for real on every theme.

No colours, font sizes of existing elements, spacing, tap-target sizes or keyboard behaviour were changed. Another Team Two worker is fixing those.

## What was fixed

### 1. One `main` landmark on every page (all 31 themes)

Screen-reader users jump to the "main" part of a page to skip the header. 29 themes had none; adire and accra had one only on the home page.

- `ThemedShop` now wraps the page content (between the header and the footer) in one `<main>`. The header, menus, footer and "added to bag" message stay outside it.
- The `<main>` inside the adire and accra home pages is now a `<div>`, so there is never more than one.
- Layout: `<main>` is a plain block with no styles, and no stylesheet targets it. We rendered every theme before and after the change in Chrome (desktop and phone widths) and compared screenshots (see "How we checked").
- One page already had its own `<main>` around the theme: the merchant theme canvas under `/platform/app/workspace/themes/…/canvas`. It now passes `mainLandmark={false}`, so that page still has exactly one `<main>` and its "Skip to content" link still works. There are no skip links inside the themes themselves.

### 2. Naira prices (original, maison, prism, muse, district, adire, accra, and cinema's close-up view)

Some sections showed "NGN 42,500.00" instead of "₦42,500.00". All theme components now use one shared price formatter, `formatThemePrice` / `themeProductPrice` in `lib/theme-catalogue.ts`. It uses the same rule `ThemedShop` already used: Naira in the Nigerian format, pounds in the UK format. Prices are only formatted, never converted or changed. The studio's preview-bag subtotal uses it too.

### 3. Products with no photo (cinema, maison, prism, muse, terra, district, adire, accra)

These themes drew an image with no picture (a broken image). They now show a plain placeholder block: the product's initials and the words "No photo". Screen readers hear "<product name>: no photo available". It is not a stock photo and not a fake picture. The block is drawn at the same size as the photo it replaces, so the layout does not jump. The new pieces are `components/themes/ProductPhotoPlaceholder.tsx` and its own stylesheet, `photo-placeholder.module.css`. No existing stylesheet was edited.

### 4. Builder instructions shown to shoppers (adire, muse, terra)

- **adire:** "Make this space your own…" is replaced by the merchant's published store story (the first 320 characters) when there is one. When there is none, the paragraph is not shown. On an empty store, "Your campaign image belongs here" and the "Your next collection" caption are hidden. Demo mode in the studio still shows its guidance.
- **terra:** the "Behind the collection" chapters showed placeholder story text. On a real store they now show the merchant's published story. When no story is published, the whole block is hidden. Demo mode is unchanged.
- **muse:** the note "Marker positions are a design example, not merchant-authored product placements" was meant for the merchant. Shoppers now see a plain, honest version: "The numbers choose a piece to view. They do not show where it appears in the photo." We kept a note on purpose, because without one the numbered markers could suggest that a product is in the photo when it is not. The owner may prefer to remove the markers instead (see "Decisions").

The merchant story is the same published "About" content the themes already load for the story page (`useThemeMerchantContent`). Nothing new is fetched.

### 5. Sold-out items: a second safety check (all themes)

The theme catalogue code (`themeCatalogue` in `lib/theme-catalogue.ts`) now drops any row that says it is not sellable: status not "active", lifecycle not "active", or availability not "available". Before, only the products API did this. Rows that do not carry these fields (older tests and callers) are unaffected. The availability value is now passed through to the theme as `availability`. The test that recorded this gap is now a real assertion.

## What remains, and why

- **Merchant navigation still cannot reach a theme.** There is no published-navigation content anywhere in the system yet: no table, no API and no admin screen. A `navigation` prop on `ThemedShop` would have nothing to feed it, so this is a product and schema decision, not a small fix. The test that records the gap is unchanged. Next step: decide where merchants publish menu links (for example a "navigation" entry in Content publishing). Then pass it into the header's existing `<nav>`.
- **Server rendering still shows "Loading…" for the merchant story and social links.** This is unchanged. The content loads in the browser. Because of this, the adire and terra story blocks appear only after that load.
- **The placeholder size is copied from the theme rules.** If someone later changes a photo height in `premium.module.css` or `showroom.module.css`, the matching size in `photo-placeholder.module.css` should change too. The theme demo's "Experimental 3D" view has no product photos, so it is not affected.

## Decisions for the owner or Team One

1. muse: keep the honest marker note, or remove the numbered markers from real stores.
2. Where merchants should publish navigation links (needed before themes can show them).

## How we checked

- `npx tsc --noEmit`: no errors.
- `npm run test:storefront`: 384 tests, all pass. This includes the acceptance suite (319 tests, 0 known failures) and 5 new tests: the shared price format, the defensive sold-out filter, a theme inside a page that already has a `main`, the merchant story replacing builder text, and the no-photo placeholder.
- `npm run test:store-access`: 284 tests, all pass.
- Visual check: we rendered every theme's home, collection and product pages before and after the change with real stylesheets in headless Chrome. Products had photos, so only the `main` and price changes apply. We compared the screenshots at desktop width and the home pages at phone width.
  - Result: 186 screenshots. 164 are pixel-identical, including every collection and product page and every page of the 22 themes that only needed the `main` fix. So the new `<main>` changes nothing on screen.
  - The other 22 differ only where we meant them to: Naira prices on the home pages of original, maison, prism, muse, district, adire and accra; the muse note; the adire statement paragraph (hidden, because no story loads in a static render); and the terra story block (hidden for the same reason).

## Files changed

- `components/themes/ThemedShop.tsx`: adds the `<main>` wrapper, uses the shared price formatter and passes the published story to the adire, accra and premium sections.
- `components/themes/AfricanShopExperience.tsx`: turns `main` into `div`, uses the shared price, adds the no-photo placeholder and removes builder text.
- `components/themes/PremiumExperience.tsx`: uses the shared price, adds the no-photo placeholder and fixes the muse and terra text.
- `components/themes/Showroom.tsx`: uses the shared price and adds the no-photo placeholder.
- `components/themes/OriginalThemeHome.tsx`: uses the shared price.
- `lib/theme-catalogue.ts`: adds the shared price formatter and the defensive sellable filter. `lib/theme-studio.ts` gains the optional `availability` field.
- `app/platform/app/workspace/themes/[themeId]/canvas/page.tsx`: passes `mainLandmark={false}`.
- New: `components/themes/ProductPhotoPlaceholder.tsx` and `photo-placeholder.module.css`.
- `tests/theme-real-data-acceptance.test.tsx`: known failures emptied, the availability gap is now a real test, and 5 new tests.
