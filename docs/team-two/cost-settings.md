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

## Approve pop-up shows what you keep (added 5 Dec 2026)
When you approve a product on the Product Discovery page, the pop-up now lists the price you charge, supplier cost, shipping, packing and payment fee, and **what you keep per sale (£ and %)**. It uses the Cost settings saved in this browser for that product's market. You can start from any of three boxes and the other two follow: **customer price**, **profit I want to keep per sale**, or **margin I want**. A price that loses money is flagged in red, and the lowest price that does not lose money is shown. The starting price is your planned multiple of the supplier cost. Without saved settings the pop-up is the plain price box and says where to save them. Approving still only adds the product to the catalogue in pending review.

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

## Search interest from Google Trends (added 5 Dec 2026)
On the Discovery Ranking page, "Search interest (Google Trends, free)" lets you paste the CSV that Google Trends gives you for a product word (Interest over time, past 12 months). The ranking then shows **Rising, Steady or Falling** beside each matching product (last 4 weeks against the 4 before). It is kept in this browser only, needs no key or account, and costs nothing. It measures searches, **not sales**, so it does not change the score and the overall score stays withheld until real sales data exists.

## Search box on Product discovery (added 5 Dec 2026)
The candidate list has a search box (name, category, SKU) and an order menu (supplier cost lowest or highest first, name A to Z). The Discovery Ranking list has a product-name search box too.

## VAT rate and competitor price in the approve pop-up (added 5 Dec 2026)
- **VAT or sales tax (%)** is a new optional box in Cost settings for each market. Leave it empty until your accountant confirms the rate (UK standard rate is normally 20%, Nigeria 7.5%; confirm both). When set, the approve pop-up treats your customer price as including VAT, shows the VAT as its own line, and takes it off before showing what you keep. Prices and margins for profit and margin boxes follow. With no rate nothing changes.
- The Discovery Ranking margin column still excludes VAT (it is a best case and says so).
- **Optional competitor price** box in the approve pop-up: type what a similar product sells for elsewhere. It shows how far above or below it your price is and what you would keep if you matched it. It is not saved.
- The Product discovery search box now sits on its own row so it is no longer squeezed.
- Research on UK, Nigeria and USA tax and structure is in the Claude Doc "ZAYVI: UK, Nigeria and USA tax and business structure".

## Products edit form: £ sign, profit panel and scrolling (added 5 Dec 2026)
- The price box now shows a **£** and the label "Price (GBP)".
- Under it, **What you keep per sale (UK)**: type what the supplier charges you per item (remembered in this browser for that product, never sent to the catalogue) and you see the same line-by-line breakdown as in the approve pop-up, using your saved UK Cost settings. You can also type the profit or margin you want and the price above is filled in, or type a similar product's price elsewhere to see how far above or below it you are. Only the price you save with the form is stored.
- Clicking **Edit** on a product lower down the list now scrolls to the form, and closing or saving returns you to that product.
