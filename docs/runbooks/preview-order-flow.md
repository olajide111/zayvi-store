# Zayvi order flow acceptance

Track checkout, delivery, fulfilment, returns and refunds as one release. Keep the flow open until the evidence below is recorded for both countries. Record a blocked step against the same test order when work moves to another area.

## Release evidence

As of 3 December 2026, Vercel reports ready branch builds for the merchant and operations changes. The merchant Lambda code upload proceeded, but AWS rejected version publication. The deployment did not update the `live` alias. A separate commerce Lambda update was verified at the older Square ledger commit. Verify the release versions before using a branch build for acceptance.

| Surface | Review or evidence | Completion gate |
| --- | --- | --- |
| Merchant setup and checkout | [Merchant PR #181](https://github.com/olajide111/zayvi-store/pull/181) and [Vercel branch build](https://vercel.com/olajide111s-projects/zayvi-store/7xWzL8VW4BvrVWi3AcvpFzAx9Zyw) | Verify the published merchant Lambda version behind `live` and test the matching frontend. |
| Operations and refund matching | [Operations PR #182](https://github.com/olajide111/zayvi-store/pull/182) and [Vercel branch build](https://vercel.com/olajide111s-projects/zayvi-store/B5V5jsXsumVY7shs53hm8Yz8DDGL) | Verify the matching commerce Lambda revision and test the operations frontend. |
| Actual dispatch and delivery | Preview payments cannot authorise real fulfilment. | Exercise execution in isolated test data, then verify the chosen delivery method in a controlled launch pilot. Carrier booking and live tracking sync require separate provider evidence. |
| Merchant orders and public sales | The seller workspace reads recent commerce orders for its signed-in store. Orders show recorded carrier or handover references and dispatch and delivery dates. Private checkout tests are visible in Payments. | Verify the merchant Orders page in Preview, connect public selling and complete seller order actions. |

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
| Dispatch and delivery | Confirm the Preview test payment cannot dispatch. In isolated execution data, record a courier tracking number or an own-delivery handover reference, confirm delivery, and verify that shipment evidence remains on the order. |
| Return and refund | Open the return from its order. Issue the test refund through the provider workflow, match its reference and exact amount in Returns, then complete the eligible return. Repeat for each market and verify that a reused or mismatched reference is rejected. |
| Merchant visibility | Confirm each merchant can see only their own orders, with market, total, payment and fulfilment status, and an open return count. Confirm a recorded dispatch and delivery appear against the correct items. Verify seller dispatch and returns actions when they are connected. |

For Nigeria, use the [Kredal team handoff](../payments/kredal-team-handoff.md) to track guest card availability, signed card-paid reconciliation, and refund evidence. Close those checks against the same test references recorded above.
