# Team Two reviews of Team One pull requests

Read-only reviews. Nothing was merged, changed or commented on in Team One's branches.

## #194 Kredal Preview release (4 December 2026): no blockers
- Refund route: admin login, blocked in production, refunds only against an approved return, idempotency key, no free-form amount.
- Both webhook paths check the signature before reading the message; the new "test" event shortcut only accepts a strictly test-shaped message.
- Payment attempts: the order row is locked (`FOR UPDATE`), a second attempt is allowed only after the latest one verifiably expired, and an existing attempt key is no longer overwritten (`DO NOTHING`). A payment on an earlier attempt is flagged for reconciliation instead of being applied.
- Catch-up route: now reads one connection's cursor and refuses events for another connection or malformed pages.
- Merchant menu: only a fixed list of destinations can be chosen, so no free-form links; contact email is format checked; server actions need the merchant session.
- Minor: the refund route returns raw error text to the admin (test mode only). The catch-up route stops on one malformed event rather than skipping it, which is safe but can stall until fixed.

## #195 Storefront tabs (4 December 2026): no technical blockers, one owner decision
- Touch targets 44 px, visible focus, `aria-pressed` and `aria-expanded` used correctly, SVG icons, new classes all defined.
- It changes what customers see on the connected Default Store. `AGENTS.md` says the Default Store only changes on the owner's explicit request (22 November authorised a spacing and product-display refresh only). Owner should confirm before merge. On-device checks are still pending.

## #182, #184, #185 (4 December 2026): no blockers in what was read, one conflict to settle
Reviewed the payment, refund, webhook and merchant-content code only. Tests were not run, the Lambdas were not deployed or exercised, and the screen (UI) changes were not read.

**#185 Kredal staging contract**
- The webhook checks the signature before it looks at the new "test" event, and accepts a test event only if it is marked non-live with no business and no connection.
- Refund route: the amount can no longer come from the browser (any `amountMinor` is refused). A partial refund comes from an approved return, matched on order, market and currency. The idempotency key is the return ID, so a retry cannot pay twice. Test mode is still required.

**#182 Seller fulfilment and refund matching**
- Square refund evidence is rebuilt on the server from the reference. Anything the browser sends as `verifiedSquareRefund` is dropped.
- The Lambda matches a refund on reference, original payment, exact amount and currency, refuses a reference already used by another return, and writes the match to the audit log. The order row is locked so two returns cannot claim the same refund.

**#184 Merchant categories and storefront pages**
- About, Contact and Delivery text is shown as plain text, with length limits and an email format check. No HTML injection found. Categories are limited to 64 characters with no control characters.

**To settle before merging**
1. #182 and #185 both rewrite the same refund route and Lambda, with different rules (#185 refuses any amount; #182 still accepts one for orders with no return and refuses a return that already has a refund reference). Merge one first and rebase the other. Team One decides which rules win.
2. Neither checks on our side that total refunds stay within the amount paid; both rely on Kredal to refuse an over-refund. Fine in test mode. Add the check before real money moves.
3. #184 needs the merchant Lambda deployed before the frontend, and its signed-in Preview checks are still pending (Team One and the owner, not Team Two).
