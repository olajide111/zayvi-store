# Visual and accessibility QA (package a11y-qa)

Branch `team2/a11y-report`. Nothing in the theme code was changed. This note, two contact sheets and the QA script (`tools/team-two-qa/`) are the only additions. The 384 full screenshots (8 MB) are deliberately NOT stored in the repo, to keep it small; they were sent to the owner as a zip and can be regenerated with the script.

## Summary for the owner

- **What was checked.** 31 themes plus the Default Store baseline (32 in all). Each was opened on four screens (home, collection, product, bag) at three sizes (phone 390x844, tablet 820x1180, desktop 1440x900). That is 384 screens, and all 384 loaded. Everything runs on sample data, so none of it touches real orders.
- **The good news.** Keyboard use works. In every theme you can reach the controls with the Tab key and see where you are (one gap: Terra home skips three controls, D12). In 30 of 31 themes the keyboard-only "add to bag" step worked and the page announced it to screen readers. Calm-motion settings are respected: with "reduce motion" switched on, no theme has a looping or long animation running.
- **What needs fixing (no code was changed).**
  1. Mayfair is wider than a phone screen on its home page (55px of sideways scroll), which makes content hard to reach.
  2. Five themes (African Editorial, Atelier Minimal, Mayfair, Camden, Soho) have text that is too faint to read comfortably. Camden and Mayfair have small light-pink text on a red/orange background (about 3.9 to 1; the minimum is 4.5 to 1). The other three have tiny picture captions (4 to 7 pixels tall) that are also faint.
  3. Pulse and Monolith overflow the screen by about 30px on tablet and desktop, and their intro paragraph runs to the right edge on phones.
  4. Eleven themes have buttons or links smaller than the 24x24 pixel minimum, most often the little "Submit search" arrow (17px wide).
- **Not proven.** This is an automated pass plus targeted keyboard checks. It is not a substitute for a screen-reader test or a human review. See "What could not be checked".

## How this was run

- Local `next dev` server, Chromium through Playwright, axe-core 4.10.2 (installed outside the repo, not in `package.json`) with the WCAG 2.0, 2.1 and 2.2 A and AA rule sets.
- Theme preview pages sit behind the admin login (`proxy.ts`). I did not use any real credential. I started the local server with two made-up secrets and let the script create a matching session cookie for that local server only. Without that cookie the same URLs redirect to `/admin` (checked: HTTP 303). The two public routes (`/admin/pilots/default/preview` and `/demo`) need no cookie.
- Google Fonts and Unsplash are unreachable here. Fonts fell back to system fonts and photos did not load (the alt text shows instead). The Google Fonts requests were blocked inside the test browser only; no app code was changed.
- The Next.js dev "N" badge was hidden in screenshots and ignored in checks. `next dev` also rewrote `AGENTS.md`; that change was reverted and is not committed.
- Rerun: `node tools/team-two-qa/a11y-qa.cjs --themes=<ids> ...` (options at the top of the script), then `node tools/team-two-qa/summarise.cjs <out dir>`.

## Evidence

- Screenshots (not in the repo; regenerate with `tools/team-two-qa/a11y-qa.cjs` or ask for the zip): `<theme>/<theme>__<screen>__<size>.webp`, 384 files, 8.1 MB in total (webp, quality 70, scale 1). Each shows the top of the page only (the first screen), not the full page height. axe and the other checks cover the whole page.
- Contact sheets: `docs/team-two/a11y-qa/sheet_home_phone.webp` (all 32 on phone) and `sheet_home_desktop.webp`.
- Theme ids tested: atelier, horizon, circuit, pantry, habitat, trade, pulse, orbit, studio, bazaar, monolith, playroom, cinema, maison, prism, muse, terra, district, adire, accra, fashion-showroom, african-editorial, modern-marketplace, atelier-minimal, fresh-market, spec-sheet, mayfair, camden, soho, canvas, original, plus `default-pilot` (the Default Store).

## Results per theme

Each row covers all four screens. Axe = WCAG 2.2 AA rules. Sideways scroll = page wider than the screen at 390px (tablet and desktop overflow is in the defect list). Tap targets = visible buttons and links under 24x24 px (inline links in sentences are exempt). Keyboard = up to 120 Tab presses on desktop, every stop shows an outline or shadow, and at least 90% of the interactive elements are reached. Reduced motion = no running looping or 3s+ animation with `prefers-reduced-motion: reduce`.

| Theme | Screens checked | axe WCAG 2.2 AA | No sideways scroll (phone) | Tap targets 24px | Keyboard + focus ring | Reduced motion |
|---|---|---|---|---|---|---|
| default-pilot | 4 of 4 views x 3 sizes | PASS | PASS | FAIL (up to 17 small) | PASS | PASS |
| atelier | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| horizon | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| circuit | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| pantry | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| habitat | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| trade | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| pulse | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| orbit | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| studio | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| bazaar | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| monolith | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| playroom | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| cinema | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| maison | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| prism | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| muse | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| terra | 4 of 4 views x 3 sizes | PASS | PASS | PASS | FAIL (home) | PASS |
| district | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| adire | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| accra | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| fashion-showroom | 4 of 4 views x 3 sizes | PASS | PASS | PASS | PASS | PASS |
| african-editorial | 4 of 4 views x 3 sizes | FAIL (color-contrast) | PASS | FAIL (up to 2 small) | PASS | PASS |
| modern-marketplace | 4 of 4 views x 3 sizes | PASS | PASS | FAIL (up to 1 small) | PASS | PASS |
| atelier-minimal | 4 of 4 views x 3 sizes | FAIL (color-contrast) | PASS | FAIL (up to 2 small) | PASS | PASS |
| fresh-market | 4 of 4 views x 3 sizes | PASS | PASS | FAIL (up to 3 small) | PASS | PASS (idle motion on in 1 views) |
| spec-sheet | 4 of 4 views x 3 sizes | PASS | PASS | FAIL (up to 8 small) | PASS | PASS |
| mayfair | 4 of 4 views x 3 sizes | FAIL (color-contrast) | FAIL home(+55px) | FAIL (up to 2 small) | PASS | PASS |
| camden | 4 of 4 views x 3 sizes | FAIL (color-contrast) | PASS | FAIL (up to 3 small) | PASS | PASS |
| soho | 4 of 4 views x 3 sizes | FAIL (color-contrast) | PASS | FAIL (up to 2 small) | PASS | PASS |
| canvas | 4 of 4 views x 3 sizes | PASS | PASS | FAIL (up to 2 small) | PASS | PASS |
| original | 4 of 4 views x 3 sizes | PASS | PASS | FAIL (up to 4 small) | PASS | PASS |

Other checks, run once for all themes:

| Check | Result |
|---|---|
| Idle animation with `motion=expressive`, home and product, reduced motion on | PASS in all 31 themes and the Default Store (only Fresh Market has an idle loop, `harvestDrift`, and it stops under reduce). |
| Keyboard "add to bag" on the product screen (Tab, Enter, Escape) | 30 of 31 themes: button reachable, page updates, a live region exists, focus is not lost. Fashion Showroom: no live region and focus is lost after Escape. Default Store: the add button was not found by the script, so not covered. |
| Static review of CSS | `prefers-reduced-motion` guards exist in every module that defines `@keyframes` (`shop`, `original-theme`, `showroom`, `fresh-motion`, `zdx-refined`); `lib/animate-to-bag.ts` and `useFreshShoppingMotion.ts` also check it. |
| Admin theme pages (`/admin/themes`, `/admin/themes/mayfair`, `/released`, `/directions`, the `/demo` wrappers, `/admin/pilots/default`, `/admin/pilots/hammy/demo`) | Loaded. Failures are listed as D12 below. |

## Ranked defect list

Severity: High = blocks or badly hurts use for some people; Medium = fails a WCAG 2.2 AA rule but has a workaround; Low = minor or best-practice. File and line hints are for Team One; line numbers refer to the current branch and several CSS files are minified onto few lines.

| # | Sev | Theme | Screen | Rule | Element / where | Suggested fix |
|---|---|---|---|---|---|---|
| D1 | High | Mayfair | Home, phone | WCAG 1.4.10 Reflow | Page is 55px wider than 390px. Culprits: `.departmentIntro` and the rotated `.departmentFloatA/B/C` pictures (negative offsets `left:-2%`, `right:-1%`), and a "Home" button at right edge 418px. `components/storefront-directions/zdx-refined.module.css` line 26. | Contain the department hall (`overflow-x: clip` on its wrapper) and keep the floating art inside the column on narrow screens. |
| D2 | High | Camden (all screens), Mayfair (bag) | footer / bag note | 1.4.3 Contrast (axe `color-contrast`, serious) | `footer > div > p` and `footer > small`, #F4D5D8 on #C82F3D = 3.9:1 (Camden). Mayfair bag: #F1DBD5 on #B8492E = 3.92:1. Text is 8 to 10px. Styles in `zdx-refined.module.css`; markup in `ZdxRefinedStorefronts.tsx`. | Use the theme's `accentInk` (#FFFFFF) instead of a tinted pink, and raise the size. |
| D3 | Medium | African Editorial, Atelier Minimal, Mayfair, Soho | home, collection, product, bag | 1.4.3 Contrast (4.1 to 4.5:1) plus unreadable size | `.artCaption` captions on product art are 4 to 7px (`zdx-refined.module.css` lines 1, 5, 7, 9); Soho `.sohoSceneNote` is 4 to 6px (lines 30, 32); `.empty > p` (empty bag) 4.25 to 4.42:1 in Atelier Minimal and Mayfair. | Raise caption size to at least 11 to 12px and darken `--r-muted` to 4.5:1 or better. If the caption is only part of the picture, put it inside the SVG with a text alternative. |
| D4 | Medium | Pulse, Monolith (probably Muse; not measured) | Home | 1.4.10 Reflow | `.heroMedia` is 28px (tablet) and 31px (desktop) wider than the screen. On phone the intro paragraph touches the right edge (see `sheet_home_phone.webp`). `components/themes/shop.module.css` line 1 (`.heroMedia` padding 36px, grid). | Make the hero a single column with `min-width:0` on the copy and media, and keep a right gutter. |
| D5 | Medium | African Editorial, Atelier Minimal, Fresh Market, Spec Sheet, Mayfair, Camden, Soho, Canvas | all | 2.5.8 Target size | "Submit search" icon button is 17px wide (42 to 44px tall). `.search button` in `zdx-refined.module.css` lines 1 and 9. | Give it `min-width: 44px`. The search input itself measures 16 to 19px tall inside a larger box; make the box the click target. |
| D6 | Medium | Default Store | home, collection, product | 2.5.8 | Card title links 20 to 21px tall (`.cardTitle`, `components/pilots/default-store-shop.module.css` lines 63, 164, 244); "Men" and "Kids" nav 23x50; "Shop all" 43x17 on phone; "Back to the collection" 151x17. (AGENTS.md treats the Default Store as an independent baseline, so Team One decides.) | `display:inline-block; min-height:24px` or add padding. |
| D7 | Medium | Spec Sheet | collection, home, product | 2.5.8 | "Compare ..." checkboxes 16x16 (13x13 on phone). | Make the checkbox label the 24px+ hit area. |
| D8 | Medium | Admin | `/admin/themes/directions`, `/admin/pilots/default` | 1.4.3 | `.text-gray-400.text-xs` is #99A1AF on white = 2.6:1 (7 elements); `.text-slate-500` is 4.2:1. | Use gray-600 / slate-600. |
| D9 | Low | Fresh Market, Camden, Zayvi Original | home, others | 2.5.8 | Chip buttons "Oils" 18x44 and "Tops" 23x44; Original product-name buttons 147 to 254 x 21 to 23 (`original-theme.module.css`, `.productName`). | `min-width:24px` / `min-height:24px`. |
| D10 | Low | Fashion Showroom | product | 4.1.3 Status messages; focus order | After Enter on "Add to sample bag" no live region; after Escape focus lands on the page body. | Add `aria-live="polite"` bag status; return focus to the trigger. |
| D11 | Low | Fashion Showroom (home, collection, bag), Cinema (home) | - | Best practice | No `h1` on those screens (and none on the `/demo` wrapper pages: `ThemeDemo.tsx`). | One `h1` per screen. |
| D12 | Low | Terra | Home | 2.1.1 Keyboard (needs a human look) | 25 of 28 interactive elements were reached by Tab. | Check which three are skipped (likely a carousel). |
| D13 | Low | All storefront previews | - | 2.4.1 (passes via landmarks) | None of 128 desktop screens starts with a skip link. Admin pages have one. | Optional. |
| D14 | Low | Demo wrapper pages | `/admin/themes/<id>/demo` | 2.5.8 | Toolbar links "All themes", "Open design studio", "Open without frame" are 16px tall. | Padding or `min-height:24px`. |

Passes worth noting: no axe failures at all in 26 of 31 themes and the Default Store; no forced horizontal scroll on phone except Mayfair home; focus indicators present on every focus stop checked.

## What could not be checked

- **Screen readers** (NVDA, VoiceOver, TalkBack): not run. Names, roles and live regions were checked only by axe and DOM inspection.
- **Photos.** Images are hotlinked from `images.unsplash.com`, which is unreachable here, so photos did not load and the alt text shows. Text drawn over photos could not be contrast-tested (axe reports it as "needs review"). Screenshots look emptier than the real thing and any hero-over-photo text needs a human check with real images.
- **Fonts.** Google Fonts was blocked, so line breaks and heights can differ slightly in production. Line height and tap sizes measured with fallback fonts.
- **Screenshots show the first screen only**, not the full length of each page.
- **Not tested:** 200% and 400% zoom, 320px width, dark mode and forced-colors, real touch devices, landscape, text-spacing overrides, focus indicator contrast ratio (only that an indicator exists), focus not obscured (2.4.11), drag alternatives (2.5.7), and the Cinema 3D showroom mode.
- **Interaction-triggered motion** (the add-to-bag fly animation, basket drawer, hover effects) was reviewed in code only, not triggered under reduced motion.
- **Not reachable in the sandbox:** the merchant workspace theme routes (`/platform/app/workspace/themes/**`) need a merchant session issued by the backend, so none of them were opened; the live-data previews (`source=store`) need real catalogue data; Hammy pilot storefront preview and its integrations pages (only the demo wrapper was loaded); all real checkout and payment screens (none exist in these previews).
- **Default Store keyboard add-to-bag** was not exercised (button label not matched by the script).
- **Admin cookie note.** Theme previews were reached with a locally generated cookie on a throwaway local server. Production access control was not tested or touched.

## Decisions for Team One / the owner

1. Fix D1 and D2 first (they are visible to every shopper using those themes).
2. Decide whether captions on product art (D3) are meant to be read; if decorative, change how they are exposed rather than just recolouring.
3. Add a CI job that runs `tools/team-two-qa/a11y-qa.cjs --quick` against `next start`; a full run of all themes takes about 25 minutes with three parallel runs.
4. Re-run the photo-dependent checks once with real or locally hosted images.
