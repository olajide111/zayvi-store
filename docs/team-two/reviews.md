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
