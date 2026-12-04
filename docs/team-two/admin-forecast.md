# Forecast and trends (admin screen)

**Where:** Admin, Insights, "Forecast and trends" (`/admin/insights/forecast`). Admin only, read-only.

## What the owner sees

- One section per currency: United Kingdom (GBP) and Nigeria (NGN). The two are never added together.
- Two charts per market: **paid orders per week** and **paid sales per week**. The solid line is what really happened.
- When a market has enough full weeks, a dashed line shows an estimate for the next 8 weeks, with a shaded "likely range". Every estimate is labelled **"Estimate, not a promise"**.
- "Beat the simple guess: Yes / No". The estimate is replayed on past weeks and compared with a simple guess (repeat recent weeks). If it did not do better, the screen says so and confidence is Low.
- Direction (rising, falling, or no clear rise or fall), the method used, and why the confidence level is what it is.
- "Show the numbers week by week": a table with every actual week and every estimated week with its range.
- If a market has too little history: the history only, plus exactly how many more full weeks are needed. No forecast is shown.
- If the order database is not connected: a clear "Order data is not connected" message. Nothing is estimated.

## Where the data comes from

The screen reads the same backend endpoints as existing admin pages, with GET only:

| Source | Used by | Limit |
|---|---|---|
| `GET /analytics?range=all` daily totals | Sales Analytics page | Last 90 days only |
| `GET /orders` | Orders page | Latest 250 orders only |

A week is used only if at least one source covers the whole week, so a cut-off never shows up as a fake drop in sales. Inside the 90-day window the daily totals are used; before it the order list is used. The current, unfinished week is left out. The route returns weekly totals only: no customer names or emails.

Code: `lib/insights/forecast-trends.ts` (pure, tested), `app/api/admin/insights/forecast/route.ts` (admin-session guard), `components/admin/ForecastTrendsView.tsx`, `app/admin/insights/forecast/page.tsx`. The maths is the existing `lib/discovery/forecast.ts` (see `discovery.md`).

## Rules and assumptions (also shown on screen)

- **Assumption:** a paid order is one whose payment status is paid today (same rule as Sales Analytics). An order refunded later drops out of the week it was placed.
- **Assumption:** weeks run Monday to Sunday in UTC.
- **Assumption:** the likely range assumes the coming weeks miss by about as much as past weeks did. Promotions, new products and stock-outs are not known to the estimate.
- Minimum history for a forecast: 12 full weeks (8 for the smoothing model plus 4 weeks to check it against the simple guess). If a repeating pattern is found, more weeks may be needed; the screen states the number.

## What is missing (needs Team One or the owner)

- **Longer history.** Because of the two backend limits above, the screen can never see more than about 13 weeks once the store has more than 250 orders. A forecast with a yearly pattern needs 2 years. Team One would need to add a read-only weekly-totals endpoint (for example `GET /analytics/weekly`, grouped by currency) with no row cap. No schema change is needed; it is a query over `commerce_orders`.
- **Real orders.** Until the store has at least 12 full weeks of paid orders in a market, that market shows history only.
- Nothing is stored: forecasts are recalculated each time the page opens.
