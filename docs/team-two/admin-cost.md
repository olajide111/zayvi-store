# Admin screen: Cost and profit (/admin/insights/costs)

## What it shows
A read-only calculator. You pick a market (UK in GBP or Nigeria in NGN, never mixed), type a selling price, supplier cost and delivery cost, and choose a payment provider. The screen shows the payment fee, profit per sale, margin and the break-even price (the lowest price that does not lose money). Below it is the monthly running-cost template.

## Where the data comes from
- The calculation is `lib/cost/profit-calculator.ts`, using `calculatePaymentFee` from `lib/cost/payment-fees.ts`.
- The provider list and the monthly template come from `lib/cost/payment-fees.ts` and `lib/cost/template.ts`.
- Everything you type stays in your browser. Nothing is saved or sent, so there is no API route.

## What is missing (and who must supply it)
- Payment fee rates: the code holds none (blank on purpose). They show as "Assumption" and you type them from the provider's pricing page. Confirm with the provider and an accountant.
- Every monthly price (hosting, database, email, domain, monitoring, images, AI usage) and the exchange rates show "Price needed (Team One / owner)".
- VAT is not included. Whether VAT applies in the UK and Nigeria is an owner decision.
- Cross-border fees and fee caps are not in this calculator.
