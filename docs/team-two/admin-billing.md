# Admin screen: Plans and billing

Page: /admin/billing (Insights group in the admin menu). Read-only.

What it shows
- The seller plans as the website defines them (name, summary, themes, markets, products, publishing, domain, seats, trial).
- A side-by-side table of what each plan allows.
- The current plan-checking mode (off, shadow or enforce), read on the server from ZAYVI_BILLING_ENFORCEMENT, with a one-sentence explanation of each.
- A "Not connected yet" panel: no subscription store, no payment-provider webhook, no checks in the AWS Lambdas, no plan prices set.

Where the data comes from
- lib/billing/plans.ts (plan catalogue) and lib/billing/gate.ts (mode), via lib/billing/admin-overview.ts and the admin-only route /api/admin/billing/plans.

What is missing
- Prices are not set; paid plans show "Price not set (owner decision)". Limits and grace periods are placeholders and are labelled Assumption.
- No subscriber counts or revenue exist, so none are shown.
- The page cannot change the mode or any plan. The mode is changed in hosting by Team One.
