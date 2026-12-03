# Theme real-data acceptance suite

Package: `theme-acceptance` (Team Two). Plain-language note for the owner.

## What this is

The plan says "all 30 themes pass the same real-data acceptance suite without demo fallbacks". This package builds that suite and reports honestly where each theme stands today.

- Test: `tests/theme-real-data-acceptance.test.tsx` (runs with `npm run test:storefront`).
- Data: `tests/fixtures/theme-acceptance/merchant-data.ts`. It is made-up but shaped exactly like real catalogue rows, not demo content.

## What the data contains

Clothing with sizes and colours, a product with no photo, a 130-character title, a title with `&`, quotes and angle brackets, an accented name, a sold-out product, a draft product, separate UK (GBP) and Nigeria (NGN) prices, merchant story text, Instagram and TikTok links, merchant navigation links, an empty catalogue and a one-product catalogue. Sold-out and draft rows go through the same filter as the live catalogue API, so they must never appear.

## What each theme is checked for

1. Renders home, collection and product pages without crashing (UK and Nigeria; full, empty and one-product).
2. Shows every published product name, intact and escaped, and hides sold-out and draft ones.
3. Shows prices in the market's own currency format and never the other market's.
4. Contains no demo wording or stock photos (for example "preview bag", "sample products", Unsplash photos, placeholder text meant for the merchant).
5. Shows no invented reviews, popularity, scarcity, stock or delivery claims.
6. Has one `main`, a header, a labelled navigation and one footer.
7. Gives every image alt text (an empty alt is accepted only inside a button or link that has its own name).
8. Handles a product with no photo without a broken image.
9. Says so plainly when there are no products.
10. Leaves a footer place for the merchant's social links.

## Result today: 0 of 31 themes pass everything

> Update: after the `theme-fixes` package, all 31 themes pass every check and the known-failures list is empty. See `docs/team-two/theme-fixes.md`. The table below is the original finding.

Important: the registry holds **31** themes, not 30 (20 original concepts, 6 additional directions, 3 London signatures, Canvas, and Zayvi Original). The docs say thirty and leave out Zayvi Original.

- 31 themes fail at least one check; 0 pass all checks.
- 22 themes fail only because of one shared gap: the page has no `main` landmark. That is a single fix (see below).
- 9 themes also have their own problems: cinema, maison, prism, muse, terra, district, adire, accra, original.
- Checks 1, 2, 5, 9 and 10 pass for every theme: no crashes, product names correct, no invented claims found, empty state present.

### Per-theme table

| Theme id | Result | Reason |
|---|---|---|
| atelier | Fails | No main landmark on any page. Everything else passes. |
| horizon | Fails | No main landmark on any page. Everything else passes. |
| circuit | Fails | No main landmark on any page. Everything else passes. |
| pantry | Fails | No main landmark on any page. Everything else passes. |
| habitat | Fails | No main landmark on any page. Everything else passes. |
| trade | Fails | No main landmark on any page. Everything else passes. |
| pulse | Fails | No main landmark on any page. Everything else passes. |
| orbit | Fails | No main landmark on any page. Everything else passes. |
| studio | Fails | No main landmark on any page. Everything else passes. |
| bazaar | Fails | No main landmark on any page. Everything else passes. |
| monolith | Fails | No main landmark on any page. Everything else passes. |
| playroom | Fails | No main landmark on any page. Everything else passes. |
| cinema | Fails | No main landmark on any page. A product with no photo shows a broken image. |
| maison | Fails | No main landmark on any page. Naira prices in the feature section read "NGN ...". A product with no photo shows a broken image. |
| prism | Fails | No main landmark on any page. Naira prices in the feature section read "NGN ...". A product with no photo shows a broken image. |
| muse | Fails | No main landmark on any page. Naira prices in the feature section read "NGN ...". A product with no photo shows a broken image. Shoppers see the note "Marker positions are a design example". |
| terra | Fails | No main landmark on any page. A product with no photo shows a broken image. The "Behind the collection" chapters show placeholder text ("Add verified information ... before publishing") to shoppers. |
| district | Fails | No main landmark on any page. Naira prices in the feature section read "NGN ...". A product with no photo shows a broken image. |
| adire | Fails | Main landmark only on the home page. Naira prices on the home page read "NGN 42,500.00" not "₦42,500.00". A product with no photo shows a broken image. Shoppers see builder text ("Make this space your own", "Your campaign image belongs here"). |
| accra | Fails | Main landmark only on the home page. Naira prices on the home page read "NGN 42,500.00". A product with no photo shows a broken image. |
| fashion-showroom | Fails | No main landmark on any page. Everything else passes. |
| african-editorial | Fails | No main landmark on any page. Everything else passes. |
| modern-marketplace | Fails | No main landmark on any page. Everything else passes. |
| atelier-minimal | Fails | No main landmark on any page. Everything else passes. |
| fresh-market | Fails | No main landmark on any page. Everything else passes. |
| spec-sheet | Fails | No main landmark on any page. Everything else passes. |
| mayfair | Fails | No main landmark on any page. Everything else passes. |
| camden | Fails | No main landmark on any page. Everything else passes. |
| soho | Fails | No main landmark on any page. Everything else passes. |
| canvas | Fails | No main landmark on any page. Everything else passes. |
| original | Fails | No main landmark on any page. Naira prices on the home page read "NGN 42,500.00". |

## How known failures are handled

They are not skipped. Each one is listed in `KNOWN_FAILURES` inside the test with its reason, and the test asserts the problem is still there. CI stays green, and the day a theme is fixed its test turns red with "now passes, remove it from KNOWN_FAILURES", so the list cannot go stale.

## Gaps that affect every theme (not per-theme)

- Merchant navigation cannot reach a theme. Themes only have a fixed "Shop collection / Our story" menu, so published links such as "Size guide" never appear (a test records this).
- The theme catalogue code drops the availability field. Sold-out items are hidden only because the API filters them first. A second safety check in the theme code would be safer (a test records this).
- Merchant story and social links load in the browser after the page loads, so server rendering only shows "Loading..." placeholders. The components are tested directly with the fixture.
- Variants (sizes, colours) are removed before themes see products, so themes cannot show them. Variants are chosen in the quick-view window instead.

## Suggested fixes (not done here)

- Wrap the theme page content in a single `<main>`, and change the `<main>` in the two African themes (adire, accra) to a `<div>`. This fixes 31 failures but changes page structure for every theme, so Team One should check the layout.
- Pass the product's market to the premium sections, Original and African themes so they format Naira as "₦".
- Show the text fallback when a product has no image in the premium and African components (the shared `CatalogueImage` component already does this).
- Hide or replace builder placeholder text on real stores (adire, muse, terra).

## Limits

- Server rendering only: it checks the markup, not appearance, colour contrast, keyboard use or motion.
- Landmarks are checked for the theme component alone, since the surrounding page does not add a `main`.
- Home, collection and product views only; the story (about) and bag views cannot be started from props.
- Premium themes show only part of the catalogue on the home page, so a problem on a product lower down may not be seen.
- No edits were made to theme components.
