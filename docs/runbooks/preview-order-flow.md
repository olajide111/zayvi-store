# Zayvi order flow acceptance

Track checkout, delivery, fulfilment, returns and refunds as one release. Keep the flow open until the evidence below is recorded for both countries. Record a blocked step against the same test order when work moves to another area.

## Remaining work by app

| App | Work remaining | Evidence required to close |
| --- | --- | --- |
| Shopper storefront | Connect published merchant catalogue and market-specific checkout. Finish delivery options, order confirmation, tracking, return requests and support links. Nigeria guest cards and provider refund evidence depend on Kredal. | Complete a UK order and a Nigeria order using eligible test payments and follow each order through delivery, return and refund. Confirm public links, pricing and status on mobile. |
| Seller workspace | Verify signup, catalogue, content, markets and public publishing. Release own-stock dispatch and delivery. Connect stock planning, supplier handoff and seller returns and refund actions. | A signed-in merchant dispatches and delivers a reserved own-stock order, sees the resulting inventory and order status, then completes an eligible return. Verify isolation against another store. |
| Zayvi operations | Close supplier-only and hybrid fulfilment, exceptions, carrier booking and tracking where connected, and provider refund matching. | An operator can resolve a blocked order and reconcile a return against the correct provider payment without replaying it. |
| Zayvi owner | Verify owner access, sales by market and currency, payment and webhook health, and the audit trail. Verify the AWS and Vercel versions and run the release checks. | Owner access and metrics match verified orders, staff activity is attributable, and the tested versions and rollback details are recorded. |

## Release evidence

As of 3 December 2026, Vercel reports ready branch builds for the merchant and operations changes. The merchant Lambda code upload proceeded, but AWS rejected version publication. The deployment did not update the `live` alias. A separate commerce Lambda update was verified at the older Square ledger commit. Verify the release versions before using a branch build for acceptance.

| Surface | Review or evidence | Completion gate |
| --- | --- | --- |
| Merchant setup and checkout | [Merchant PR #181](https://github.com/olajide111/zayvi-store/pull/181) and [Vercel branch build](https://vercel.com/olajide111s-projects/zayvi-store/7xWzL8VW4BvrVWi3AcvpFzAx9Zyw) | Verify the published merchant Lambda version behind `live` and test the matching frontend. |
| Operations and refund matching | [Operations PR #182](https://github.com/olajide111/zayvi-store/pull/182) and [Vercel branch build](https://vercel.com/olajide111s-projects/zayvi-store/B5V5jsXsumVY7shs53hm8Yz8DDGL) | Verify the matching commerce Lambda revision and test the operations frontend. |
| Actual dispatch and delivery | Preview payments cannot authorise real fulfilment. | Exercise execution in isolated test data, then verify the chosen delivery method in a controlled launch pilot. Carrier booking and live tracking sync require separate provider evidence. |
| Merchant orders and public sales | The seller workspace reads recent commerce orders for its signed-in store. Orders show recorded carrier or handover references, dispatch and delivery dates, and the status of recent returns and refunds. Private checkout tests are visible in Payments. | Verify the merchant Orders page in Preview, verify seller dispatch and delivery for eligible own-stock orders, connect public selling and finish seller returns. |

## Unblock the merchant release

Use an approved deployment identity in the existing Preview account. The reported denial is for `lambda:PublishVersion` on `zayvi-preview-merchant-registration`. The release also requires authorisation to update that function's existing `live` alias. An AWS administrator can use an existing authorised role or grant the required permissions scoped to this function and alias. Rerun the code-only script from a clean checkout of the reviewed commit. Keep the Terraform plan that proposed deleting Preview identity and networking resources unapplied.

Record the deployment commit, the published version behind `live`, the code hash and the matching Vercel build. The script reports the previous version for rollback after a successful release.

## Steps to close the flow

Use provider test mode for checkout and refunds. Record the environment, market, order or test reference, expected and actual totals, provider references, result and evidence link. Only use internal operations for returns opened on an order it can access.

| Step | Pass criteria |
| --- | --- |
| Market delivery | Save distinct UK and Nigeria fees and areas, reopen both settings, and confirm each market kept its own values. |
| Selected product checkout | Select an additional UK draft and verify the GBP total through Square Sandbox. Repeat in NGN with Kredal test mode. Confirm the provider result appears against the original product and amount. |
| Fulfilment planning | Check own stock, supplier-only and hybrid on eligible test data. Confirm market isolation and confirm an unavailable item enters the blocked queue with a reason. |
| Dispatch and delivery | Confirm the Preview test payment cannot dispatch. In a signed-in Preview session with an active store and isolated paid commerce fixture, record a courier tracking number or own-delivery handover reference. Confirm that retries consume reserved stock once and delivery completes the order after the final allocation. Record both the merchant and commerce Lambda versions used. |
| Return and refund | Open the return from its order. Issue the test refund through the provider workflow, match its reference and exact amount in Returns, then complete the eligible return. Repeat for each market and verify that a reused or mismatched reference is rejected. |
| Merchant visibility | Confirm each merchant can see only their own orders, with market, total, payment and fulfilment status, and an open return count. Confirm a recorded dispatch and delivery appear against the correct items. Verify the seller dispatch and delivery controls. Verify each return reference and refund state matches the operations record for that order. Close seller returns actions once connected. |

For Nigeria, use the [Kredal team handoff](../payments/kredal-team-handoff.md) to track guest card availability, signed card-paid reconciliation, and refund evidence. Close those checks against the same test references recorded above.
