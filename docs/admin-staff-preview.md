# Commerce Admin staff in Preview

Sellers sign in to the Merchant App. Zayvi's internal team signs in at
`/admin` through the **Staff sign-in** option. Create each account in Cognito
and send its invitation from there. The owner sees Commerce Admin. Other
staff see a queue for the store configured in the admin AWS API.

| Role | Access |
| --- | --- |
| `owner` | Commerce Admin, sourcing decisions and the staff review history |
| `viewer` | Read-only queue |
| `operations` | Review purchase orders and returns and record follow-up notes |
| `sourcing` | Review sourcing tasks and send or decline offers on seller requests |
| `finance` | Review returns awaiting the payment provider and record follow-up notes |

Provision an invite-only Cognito user pool in London (`eu-west-2`) with
username sign-in and required authenticator-app MFA. Use a Cognito domain
and a public app client with the authorization code flow, the `openid`
scope, token revocation, and provider Cognito. Add
`https://preview.zayvi.store/api/admin/staff/callback` to the client's
allowed callbacks. Sign-in accepts Cognito's default level 4 claims
(password and authenticator app) in both tokens.

Configure these server-side variables for the Preview web deployment.

| Variable | Value |
| --- | --- |
| `ZAYVI_ADMIN_STAFF_ENABLED` | `true` |
| `ZAYVI_ADMIN_STAFF_ORIGIN` | `https://preview.zayvi.store` |
| `ZAYVI_ADMIN_STAFF_DOMAIN` | Cognito domain prefix |
| `ZAYVI_ADMIN_STAFF_POOL_ID` | Staff pool ID |
| `ZAYVI_ADMIN_STAFF_CLIENT_ID` | Staff app client ID |
| `ZAYVI_ADMIN_STAFF_SESSION_KEY` | A dedicated base64url-encoded 32-byte random key |
| `ZAYVI_ADMIN_STAFF_ACCOUNTS` | JSON keyed by each Cognito `sub` with `name` and `role` fields |

Confirm that the owner lands in Commerce Admin, an invited staff member
lands in their queue, and a staff member who calls an owner-only admin API
directly gets denied. Confirm that removing a roster entry and redeploying
denies that person's existing session. Session lifetime is capped at 30
minutes. Set `ZAYVI_ADMIN_LEGACY_DISABLED=true` after the named owner has
verified access in Preview.

Apply database migration `0033_merchant_sourcing.sql` and publish the
private merchant Lambda alias before deploying the web changes. In a new
Preview environment, the merchant database bootstrap links the sourcing
role when it provisions the merchant registrar.

Check the workflow using two seller stores and a named sourcing account.
Submit a request in one store, then confirm it is hidden from the other.
Send a matching discovery candidate with reviewed terms and accept it from
the original store. Confirm the draft appears once at the seller's price,
including after a duplicate submission. In the staff queue, record a review
and confirm the owner sees the actor and time. Review notes leave the
underlying purchase-order, return and payment statuses intact.
