# Preview owner sign-in configuration check

The storefront improvements are merged. Owner authentication is tested locally but not enabled. This procedure identifies existing AWS configuration without selecting a pool automatically, creating resources or changing the current admin login.

## Run from the repository root

Use Node.js 22 and your usual authenticated AWS CLI profile. The script pins account `001961766018` and region `eu-west-2`; a different account stops before any Cognito request.

```bash
node infra/scripts/owner-preview-preflight.cjs
```

This lists existing pool IDs and names. An empty `pools` list means this account/region has no pool available to select. Do not create or repurpose a production pool automatically. If the CLI reports missing read permissions, resolve the specifically named read operation using your AWS administrator; this check never edits IAM.

To list clients for a reviewed Preview pool, replace the example pool ID with its actual ID:

```bash
node infra/scripts/owner-preview-preflight.cjs --pool-id eu-west-2_POOL
```

To inspect a selected client, supply its actual ID and the exact intended Preview origin, without a trailing slash. Example placeholders must be replaced:

```bash
node infra/scripts/owner-preview-preflight.cjs \
  --pool-id eu-west-2_POOL \
  --client-id CLIENT \
  --origin https://YOUR-PREVIEW-HOST
```

The required resource scope defaults to `zayvi/store.access`; use `--scope` only for the exact reviewed client scope. The dedicated client's callback must match `<origin>/api/owner/auth/callback`. Choose a stable origin before provisioning; an individual Vercel deployment hostname will not remain the same on later deployments. Do not replace a production callback with a Preview URL.

## What the report means

- `configurationMatched` means only that the observed pool/client metadata matches the currently prepared adapter. Exit code 2 indicates mismatched configuration, 1 an input/read error, and 0 successful inspection or inventory.
- `activationReady` remains false. MFA enabled at pool level is not evidence that a particular session completed MFA, and token-revocation settings are not a live revocation check.
- `databaseLambdaInVpc` reports subnet attachment only. It does not prove provider connectivity, database grants, migrations or transaction behaviour. Null means that optional Lambda metadata could not be read.
- Only selected non-secret metadata and named checks are printed. The app-client secret value is excluded by CLI projection. AWS error bodies, Lambda environment variables, user records and Secrets Manager values are not printed.

The current pilot contract requires a dedicated Preview-tagged London pool, controlled owner provisioning, mandatory software-token MFA, a public PKCE/code-flow client, revocation, short-lived tokens, and exact issuer/domain/callback/scope settings. These are Zayvi pilot requirements, not a claim that every valid Cognito integration must use the same configuration. A newer issuer style, custom domain, client secret or federated login requires an adapter/assurance review rather than blindly changing an existing pool.

## Remaining activation work

1. Review provider configuration, cost and runtime placement. Hosted OAuth domain endpoints do not work through Cognito PrivateLink; adding that endpoint alone does not solve the private Lambda's outbound path.
2. Implement the typed private-database boundary, durable limiter and current provider/MFA assurance.
3. Promote the reviewed SQL proposals to new migrations, provision the exact owner membership and apply through the Preview saved-plan procedure.
4. Mount sign-in handlers/pages and migrate protected owner workspace/API guards. Verify browser cookies, logout, revocation, provider outages and actual RDS role/locking behaviour before enabling the pilot.
5. Connect Hammy's real catalogue and disabled-by-default checkout. Then build abandoned-cart recovery, offers/bundles and customer-care automation in that order.

This inspection does not enable payments or fulfilment, apply Terraform, retrieve webhook secrets or alter alarm inputs. Preserve the existing webhook-secret ARN and notification-topic ARN on later Preview plans.

References: [Cognito PrivateLink limitations](https://docs.aws.amazon.com/cognito/latest/developerguide/vpc-interface-endpoints.html), [DescribeUserPoolClient fields and token units](https://docs.aws.amazon.com/cli/latest/reference/cognito-idp/describe-user-pool-client.html), and [prepared runtime](platform-owner-runtime.md).

The empty London inventory confirmed during activation is addressed by the [opt-in Preview identity infrastructure proposal](preview-owner-identity-infrastructure.md). Its first dependency is DNS for the selected stable Preview origin.

## Merchant signup on the canonical Preview domain

For merchant signup, add `--merchant` and use `--origin https://preview.zayvi.store`. The merchant Lambda runtime uses Vercel's `x-vercel-forwarded-for` on that origin, with the system variables `VERCEL=1` and `VERCEL_ENV=preview`. Verify at the deployed ingress that client-supplied forwarding values cannot select the limiter identity. The limiter hashes the normalised address before sending it to the private service. [Vercel request headers](https://vercel.com/docs/headers/request-headers)

Test first signup separately from returning sign-in. Cognito may issue initial tokens after email confirmation even when the pool requires MFA. Verify that the Preview flow proves the required factor before creating a merchant session, and verify that a revoked session is denied. [Cognito MFA behaviour](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-settings-mfa.html)

When the Preview registration routes are mounted, the callback will check the verified access token against the pinned Cognito `/oauth2/userInfo` endpoint and match the returned `sub` to the signed tokens. Test a revoked token even if its signature and expiry still pass local verification. The client already requests `openid` for this check. Record the separate MFA evidence and repeat the revocation test after a merchant session has been created. [Cognito userInfo endpoint](https://docs.aws.amazon.com/cognito/latest/developerguide/userinfo-endpoint.html)

The merchant runtime's `readStore` operation resolves the store from a registered session and rechecks current provider assurance, tenant membership and session activity before reading the store summary. Verify the deployed application role can read the store summary columns and lock the row under RLS. The browser onboarding page can use this operation once the current-session verifier, routes and merchant Lambda package are deployed. Test with two merchant accounts and repeat after revoking one session.

The prepared merchant Lambda runtime seals the Cognito access token with a separate encryption key before sending it to the private service. The ciphertext is bound to the issuer and exact session hash. PostgreSQL accepts one write for an active registered merchant session, denies reads after expiry, and clears ciphertext on merchant logout. A failed token write stops the browser from receiving a session. Apply the checksum-tracked merchant token migration and deploy the compatible private Lambda before configuring this runtime. Configure the encryption key on the web server only.

The registration callback sets a merchant-only session cookie. When mounting the routes, read that cookie on the server and pass only the verified store name and status to the onboarding view after `readStore` succeeds. Registration errors return to the preparation page, where the browser brief remains available.

### Mount the merchant runtime

After verifying the checksum-tracked database migration and the compatible merchant Lambda at its `live` alias, set these server-only Vercel variables for the deployment behind `https://preview.zayvi.store`.

| Variable | Value |
| --- | --- |
| `ZAYVI_MERCHANT_ATTEMPT_KEY` | New 32-byte key as 64 hexadecimal characters |
| `ZAYVI_MERCHANT_PROOF_KEY` | The existing merchant Lambda proof secret, as the matching 64 hexadecimal characters |
| `ZAYVI_MERCHANT_LIMITER_KEY` | A different new 32-byte key as 64 hexadecimal characters |
| `ZAYVI_MERCHANT_TOKEN_KEY` | A different new 32-byte key as 64 hexadecimal characters |
| `ZAYVI_MERCHANT_PREVIEW_ENABLED` | `true` after the migration, Lambda, ingress and secrets are verified |

Generate three independent keys using `openssl rand -hex 32` locally, once per new key. Enter keys directly in Vercel's protected environment settings. Use the existing Secrets Manager proof value for the proof key.

Redeploy Preview and open `/platform/app/onboarding`. Create one draft with a fresh test account from the onboarding form, sign out, and confirm a returning sign-in reopens that same draft. A second test account must open only its own draft. Check the former session after logout and confirm a provider outage or revoked token denies the store read. To disable, remove the enable setting and redeploy. The production storefront and legacy owner login use separate routes.
