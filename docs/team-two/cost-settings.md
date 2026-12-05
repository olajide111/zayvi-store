# Cost settings (Discovery ranking → "Cost settings")

## In plain words
Until now every product on the Discovery ranking page showed "margin not scored", because a product waiting for review has no customer price yet. The **Cost settings** box on that page fixes this. For each market (UK, Nigeria) you enter:

| Setting | What it means |
|---|---|
| Planned price as a multiple of supplier cost | For example 2.5 means you plan to sell at 2.5 times what the supplier charges. |
| Shipping you pay per order | In pounds or naira. 0 if the customer pays it. |
| Packing per order | 0 if CJ includes it. |
| Payment fee (%) and flat fee | From your payment provider's pricing page. The code holds no real rates. |
| Exchange rate for CJ searches | Pounds or naira per US dollar. Fills the rate box on Source connections for you. |

Press **Save and recalculate**. The ranking is recalculated and each product with a supplier cost gets a margin score.

## Estimated margin column (added 5 Dec 2026)
The ranking table has an **Estimated margin (best case)** column: profit per sale in pounds or naira and the percentage, with the supplier cost and planned price underneath. A product that would lose money is shown in red with "loses money". **Order by → Estimated margin, highest first** sorts the list on it (products with no estimate go last). It works even while the overall score is withheld for lack of demand data. "Engine rank" stays the default.

## What it does not include
VAT, customs duty, import tax, marketing and returns are **not** in the margin, so it is a best case. The owner decides VAT and duty treatment; add them here once decided.

## Where the settings live
**In your browser only** (this browser, this computer). Nothing is saved on the server and there is no database or AWS change, so it works on Preview now. The catch: another browser or another person does not see them. The ranking page sends them with each request (`?costSettings=` on the existing read-only GET route, validated, used for that response, never stored).

## Team One: optional later step (needs owner sign-off)
To share one set of settings across devices and people, a small table (one row per market with the six values above, plus who changed it and when) and a read and write API are needed. That is a migration and a Lambda deploy, so it is **not** part of this change. Ask Ola for written sign-off first; the page would then read the saved values instead of the browser copy.

## Technical notes
- `lib/discovery/cost-settings.ts`: types, `parseCostSettings` (validates; never throws), `marketContextFromSettings` (planned price = lowest supplier cost × multiplier, margin inputs), `lowestUnitCost`.
- `lib/discovery/cost-settings-storage.ts`: safe browser save and load.
- `components/admin/CostSettingsPanel.tsx`; wired in `app/admin/discovery/ranking/page.tsx`; `buildAdminDiscoveryRanking` takes `costSettings`.
- The ranking route stays GET-only (a test guards this). Tests: `tests/cost-settings.test.ts`, `tests/discovery-ranking-page.test.tsx`.
