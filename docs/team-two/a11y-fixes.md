# Accessibility and layout fixes (package a11y-fixes)

Branch `team2/a11y-fixes`. This fixes most of the defects listed in `docs/team-two/a11y-qa.md` (D1 to D14). Every change is a small CSS value or a few attributes. No markup was restructured and no theme brand colour was changed.

## In short (for the owner)

- **Mayfair no longer scrolls sideways on a phone** (was 55px too wide). Pulse and Monolith no longer overflow on tablet and desktop (was about 30px).
- **Faint text now meets the WCAG 2.2 AA minimum (4.5 to 1)** in Camden, Mayfair, Soho, African Editorial and Atelier Minimal. The automated checker (axe) now finds **0 problems** in all five (it found 177 before).
- **The tiny 4 to 7 pixel picture captions** (for example "SAMPLE ILLUSTRATION", which tells shoppers the picture is not a real product photo) are now 9 to 11 pixels and darker, so people can actually read them.
- **Small buttons are bigger.** The "Submit search" arrow, short category links, the Spec Sheet "Compare" boxes, Zayvi Original product names, the marketplace search box and the demo-page toolbar links are now at least 24 by 24 pixels. Small-target count went from up to 8 per screen to **0** in the 10 themes changed.
- **Fashion Showroom** now tells screen-reader users "Wool Overcoat added to bag. 4 items in your bag." and pressing Escape closes the bag and puts the keyboard back on the button that opened it.
- **Terra was not actually broken.** The 3 "skipped" controls sit inside the closed "Behind the collection" sections. They become reachable as soon as a section is opened, which is correct behaviour.
- **Not changed, on purpose:** the Default Store (D6 and its admin page text in D8), because `AGENTS.md` says the Default Store baseline must not be changed without the owner's explicit request. This needs an owner decision.

## Before and after (measured with `tools/team-two-qa/a11y-qa.cjs`)

All 4 screens x 3 sizes per theme (12 screens each), plus the keyboard "add to bag" check. "Before" is the original QA run; "after" is this branch on a local dev server.

| Defect | Theme / page | Before | After |
|---|---|---|---|
| D1 Reflow | Mayfair home, phone | 55px sideways scroll | 0px |
| D2 Contrast | Camden footer (all screens) | 3.9:1, 24 axe failures | 4.90:1, 0 failures |
| D2 Contrast | Mayfair footer / bag | 3.92:1 | 4.79:1 |
| D3 Contrast + size | Mayfair captions, empty bag | 4.36 to 4.49:1, 5 to 7px (75 axe nodes in total with D2) | 0 axe nodes, 9 to 10px |
| D3 | Atelier Minimal captions, empty bag, "pair" caption | 3.98 to 4.27:1, 54 axe nodes | 0 axe nodes |
| D3 | African Editorial captions | 4.13 to 4.48:1, 4 to 6px, 21 axe nodes | 0, 9 to 10px |
| D3 | Soho scene note | 4.25:1, 4 to 6px | 0 axe nodes, 9 to 11px |
| D4 Reflow | Pulse and Monolith home, tablet / desktop | 28px / 31px overflow | 0px (phone intro text also gets its right margin back) |
| D5 Target size | "Submit search" in 8 themes | 17px wide | 44px wide; the search text box is now the full box height |
| D5 | Modern Marketplace search box | 18 to 22px tall | 24px or more |
| D7 | Spec Sheet compare checkboxes | 13 to 16px | 24px |
| D9 | Fresh Market "Oils", Camden "Tops" | 18 to 23px wide | 24px or more |
| D9 | Zayvi Original product names | 21 to 23px tall | 24px |
| D10 | Fashion Showroom add to bag | no status message; focus lost after Escape | polite status message; Escape returns focus to the opener |
| D12 | Terra home keyboard | 25 of 28 reached | not a defect (see above); unchanged |
| D8 | `/admin/themes/directions` | 7 axe failures (2.6:1) | 0 |
| D14 | Demo toolbar links (`/admin/themes/<id>/demo`) | 14 to 16px tall | 24px, 0 small targets |

Keyboard reach and focus indicators are unchanged in every theme checked (no regressions). No theme gained a new axe failure.

## How the colour fixes were chosen

- **Footers on the red / copper band (Camden, Mayfair):** the footer text was white mixed 80% with the band colour. It is now 94%, so it is still very slightly tinted but passes (Camden 4.90:1, Mayfair 4.79:1). The band colour itself (Camden `#C82F3D`, Mayfair `#B8492E`) is unchanged.
- **Captions, Soho scene note, empty-bag text and the Atelier "pair" caption:** these used the theme's general "muted" grey (ink 72% mixed with the page colour). Only these texts now use ink 86%. The worst case across every refined theme and every product tint is 5.6:1. The general muted colour used elsewhere is unchanged.
- **Proof in code:** `tests/a11y-contrast.test.ts` reads the real CSS values and the real theme colours, computes the WCAG contrast ratio for every theme and product tint, and fails if any drops below 4.5:1. It also checks caption sizes are at least 9px and the target-size values. It runs in `npm run test:store-access`.

## Files changed

- `components/storefront-directions/zdx-refined.module.css`: caption, scene-note, empty-bag and footer text colours and sizes; search button and nav target sizes; Spec Sheet checkboxes; Mayfair department column (`minmax(0,1fr)` so it cannot push the page wider than the phone).
- `components/themes/shop.module.css`: poster hero clips its tilted picture (`overflow-x: clip`) and keeps the phone right padding.
- `components/storefront-directions/zdx-marketplace.module.css`, `components/original.module.css`, `components/themes/demo.module.css`: minimum 24px target heights.
- `components/storefront-directions/generated/showroom-desktop.jsx` and `showroom-mobile.jsx`: a hidden polite status message, Escape closes the bag, focus moves into the bag on open and back to the opening button on close.
- `app/admin/themes/directions/page.tsx`: two `text-gray-400` labels changed to `text-gray-600`.
- Tests: `tests/a11y-contrast.test.ts` (registered in `scripts/test-store-access.mjs`) and `tests/showroom-bag-a11y.test.tsx` (registered in `scripts/test-storefront.mjs`).

## Not fixed, and why

- **D6 Default Store small links** and **`/admin/pilots/default` slate-500 label (4.2:1)**: the Default Store is a protected baseline in `AGENTS.md`. Suggested fix if the owner approves: `min-height:24px` on `.cardTitle` and the nav links, and `text-slate-600` on the "STARTER REFERENCE" label.
- **D11 missing `h1`**, **D13 skip links**, the `<main>` landmark, NGN price formatting, image placeholders and builder placeholder text: left to the other Team Two worker or out of scope.
- **Mayfair hero caption** (`.departmentCaption`, 4 to 6px at 65% opacity over the dark hero): axe could not judge it (it sits over artwork), so it was not changed. It should get the same treatment as the other captions after a human look.
- **Merchant-chosen colours**: the fixes are proven for each theme's default palette. A merchant who picks their own colours could still choose a low-contrast pair; the theme studio does not check this yet.
- The existing test `tests/theme-registry.test.ts` ("Camden campaign and its palette remain unchanged") already fails on the base branch because the Camden campaign photo paths changed after the pinned commit. It is not run by CI scripts and was not touched; the palette values it pins are unchanged.

## How to re-check

Follow `tools/team-two-qa/README.md` (local `next dev` with made-up secrets, axe-core installed outside the repo), then run for example `--themes=mayfair,camden,soho,african-editorial,atelier-minimal --interact`. Screen-reader and real-device testing are still needed; this is an automated pass.
