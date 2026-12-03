# Kredal Pay integration handoff

## Message for the Kredal team

**Subject — Zayvi guest card checkout and remaining Kredal Pay integration checks**

Hi Kredal team,

We have tested an NGN payment, automatic webhook reconciliation, cancellation and a full refund in Zayvi Preview. We want to close the full customer journey, starting with an **NGN card payment by a guest shopper**, followed by delivery and a refund against the original order. Please confirm the supported behaviour below, share the current API contract, and tell us who can help verify each area in Sandbox and production.

| Area | What we need from Kredal |
| --- | --- |
| **Guest card checkout — priority** | Confirm a guest can pay through Kredal-hosted checkout without a Kredal account or sign-in. Share the exact steps from the hosted checkout URL to selecting Card, entering card details and completing 3-D Secure or OTP where applicable. Confirm supported Nigerian and international cards for NGN payments, required buyer fields, and how card availability is determined for an active seller connection. If card needs a feature flag, seller enablement or a request field, provide its exact name and configuration procedure. |
| **Test access and examples** | Provide the Sandbox base URL and API version, an enabled test connection and a secure credential handoff. Share test card scenarios for success, decline, authentication required, abandoned authentication, and timeout. Include redacted create-payment and lookup request/response examples, with original order reference, payment ID, amount in kobo, currency, connection identity, hosted checkout URL, payment state, hold state and expiry. |
| **Hosting and return behaviour** | Confirm checkout hostnames for Sandbox and live, return URL registration and allowed domains, and what fields or query parameters appear on success, cancel and failure. Confirm what happens if a buyer closes the tab, loses the redirect, refreshes, or resumes from a new browser tab. Supply the rules for resuming expired links or creating a new attempt safely. |
| **Seller connection lifecycle** | Confirm approval, activation, revocation and reconnection rules for a separate Kredal business per seller. Share required KYB steps, permission scopes, test/live separation, and which seller or connection receives the settlement. Provide example connection events and guidance for merchants who have already approved but still appear pending in Zayvi. |
| **Payment verification and retries** | Confirm terminal versus retryable states, particularly card declines, expiry, cancellation, pending 3-D Secure, held/disputed and released. Provide the exact create, get, cancel and retry contract, idempotency-key scope and retention, conflict responses, rate limits, and when polling may be used without creating a duplicate charge. Identify the state that means funds are confirmed and an order can become eligible for fulfilment. |
| **Webhooks and missed-event recovery** | Confirm signing headers, exact raw-body HMAC format, timestamp and clock tolerance, key rotation, event types, acknowledgement and retry rules, unique event IDs and the scope of sequence numbers. Share replay/redelivery instructions and the events API cursor/pagination contract. For failed Preview deliveries, provide redacted event IDs, times, target host/path, HTTP response and retry outcome. We need one signed card-paid event that reconciles without a browser return. |
| **Partial and full refunds** | Confirm the refund API and permissions, how to send a stable idempotency key, and whether two refunds of the same amount can use separate keys on one payment. Provide redacted examples of pending, succeeded and failed refunds, including refund ID, original payment ID, exact amount in kobo, currency, timestamps, and the refund event. Clarify whether payment lookup returns every refund entry, how partial refunds affect the payment state, available refundable balance, retry behaviour, settlement timing and handling of card refund failures. |
| **Settlement, disputes and launch** | Share test and live settlement/reconciliation reports, identifiers tying a payout to payment, fees and refunds, settlement timing and failure reporting. Confirm chargeback/dispute events, how holds affect eligibility and who owns resolution. Provide the production activation checklist, separate live secrets and signing setup, operational support contact and escalation path. |

For the joint test, please enable card checkout on a test seller and walk us through this acceptance case:

1. A guest opens the Nigeria storefront, enters delivery details and checks out with a test card through the Kredal-hosted page. No Kredal or Zayvi account sign-in is required for the buyer.
2. Zayvi and Kredal show the same NGN order reference and charge amount. Closing the hosted page before returning still results in one verified payment on the original Zayvi order.
3. A declined card or abandoned authentication leaves the order unpaid and permits a safe retry. Replaying the paid event keeps one applied result.
4. A partial refund returns a unique provider reference and reconciles to the named Zayvi return and exact amount. A second same-value partial refund and a full refund on a separate order can be independently reconciled. Retrying the same refund request never refunds twice.
5. Confirm the seller account and reconciliation records that would receive the live settlement. Test payments remain in Sandbox and do not trigger actual dispatch.

Please send the API docs, redacted examples and a named contact for the joint test. Share credentials and signing material through the agreed secure channel.

Thanks,  
Olajide  
Zayvi Store

## Zayvi follow-through

- **Already evidenced in an earlier Preview test** — automatic paid reconciliation without a manual verify action, a full refund, duplicate webhook delivery and unpaid cancellation. [Integration record](./kredal-pay.md)
- **Still open** — buyer-side card availability and no-login behaviour on Kredal, card decline and authentication outcomes, missed-event recovery, refund request idempotency and multiple partial refunds, partner-ready settlement and dispute handling.
- **Partial refund requests** — start a test refund from an approved or received NGN Preview return. Zayvi reads the amount from that return and uses its ID as the refund request key. Use the same return to retry. A second refund needs its own eligible return.
- **Zayvi owns** — signed guest order session, server-calculated NGN total, order/payment evidence, delivery and fulfilment eligibility, returns and refund matching. Keep the earlier AWS deployment blocker and country-specific test evidence on the same [order-flow acceptance checklist](../runbooks/preview-order-flow.md).

## Kredal staging contract received on 3 December 2026

Kredal confirmed hosted guest card checkout on staging and an embedded option. Zayvi is using the hosted option for the first joint test. Card processing is simulated in test mode. Live provider selection and settlement are still open.

- Hosted test checkout requests Card as the preferred method. A signed test delivery is acknowledged without entering the payment ledger. Commerce expiry events leave the order open with a failed payment.
- Catch-up requests one active connection at a time, uses the connection's ledger cursor, and follows Kredal's page cursor. For individual older missed events, request redelivery because the high-water cursor only covers later sequences.
- The commerce ledger checks the Kredal payment ID as well as the order reference, connection, amount and currency. A legacy attempt can only acquire an ID when it is the only attempt on the order and its provider ID is unset or still uses the order reference as a placeholder.
- Verified expiry opens a new attempt on the same NGN Preview order, with a separate provider payment ID and an attempt-specific idempotency key. Delayed updates from older attempts leave the current order status alone. Same-value refunds now use separate return IDs. Verify both cases against Kredal staging and reconcile the refunds to the named returns. The signed expiry acknowledgement and hosted guest flow still need joint staging evidence.
