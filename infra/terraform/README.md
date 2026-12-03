# Zayvi AWS Preview infrastructure

This Terraform root owns the existing Preview state in AWS account `001961766018`, region `eu-west-2`, S3 key `zayvi/preview/terraform.tfstate`. It is not a production Terraform root. Use Terraform 1.14.9 (pinned at repository root); the configuration requires at least 1.10 for S3 native locking. Provider versions and checksums remain pinned in `.terraform.lock.hcl`.

## Current architecture

- Dedicated VPC, two private application subnets, isolated database networking and no NAT Gateway.
- Encrypted private PostgreSQL, IAM database authentication, seven-day automated backups, deletion protection and required final snapshot. Single-AZ remains the Preview availability trade-off.
- Node.js 22 commerce Lambda using the restricted `zayvi_app` database role.
- IAM-protected default HTTP API route. Vercel's existing backend role can invoke the API or commerce Lambda directly.
- Optional public, exact-match Kredal **test** webhook route with raw-body signature checks, timestamp rejection and a separate signing secret in Secrets Manager. Its dedicated receiver invokes the commerce Lambda without opening the commerce default route.
- Temporary database bootstrap applies versioned, checksum-protected migrations. Keep its enabled state until schema and application checks are complete; remove it only through a separate reviewed cleanup.
- Thirty-day logs; Lambda runtime errors, handled application errors, throttling/duration, gateway server errors and database pressure alarms. An optional existing SNS topic enables notifications. Without it, alarms are visible in CloudWatch but do not contact anyone.

The previously deployed build has demonstrated simulated payments, automatic signed-event reconciliation, refund, cancellation and duplicate event handling. See `docs/payments/kredal-pay.md` for evidence and remaining acceptance checks. Documentation of a resource is not evidence that a new change has been applied.

Existing S3 media, CloudFront, production payments and RDS protection are outside the monitoring/tooling change. The account/region guards prevent accidentally using this root for another environment.

## Validate without applying

From repository root, use Node.js 22+ and Terraform from `.terraform-version`:

```bash
node --test infra/scripts/*.test.cjs
npm --prefix infra/lambda ci
npm --prefix infra/lambda run package
npm --prefix infra/db-bootstrap ci
npm --prefix infra/db-bootstrap run package
terraform -chdir=infra/terraform fmt -check -recursive
terraform -chdir=infra/terraform init -backend=false -input=false -lockfile=readonly
terraform -chdir=infra/terraform validate
terraform -chdir=infra/terraform test
```

Both archive builds use stable names, file order and ZIP metadata. Repacking unchanged source does not create timestamp-only updates. The first switch from the old ZIP format changes package hashes once. The CA bundle and dependency toolchain are still build inputs: intentional changes to either can change package bytes. `terraform test` uses mocked AWS/archive providers and plan-only runs; it does not apply resources or contact AWS. Provider installation still requires network access.

CI runs on `zayvi-admin-dashboard`, `zayvi-aws-integration` and PRs to `main`. It packages real archives, validates Terraform and checks protected Preview invariants.

## Plan and deploy

Read [Preview infrastructure completion](../../docs/runbooks/preview-infrastructure-completion.md). From a clean reviewed commit:

```bash
bash infra/scripts/preview-plan.sh
```

The helper checks AWS identity, uses the existing default workspace, preserves bootstrap state and discovers the active signing-secret ARN without reading its value. It builds real archives and saves a full plan, then prints only resource actions in its scope check. Destructive changes, database/network/media changes and IAM changes are blocked for separate review. No `-target`, no state migration and no automatic apply are used.

Copy `preview.auto.tfvars.example` to a private `preview.auto.tfvars` only after replacing the example with your existing secret ARN and matching bootstrap state. An ARN is a resource identifier, not the signing-secret value. Keep optional notification inputs persistent too. Do not commit populated inputs, state, plans, logs or generated archives. Saved plans may contain sensitive infrastructure values; inspect them locally.

After review, apply only the saved plan printed by the helper. Additional alarms/custom metrics can add CloudWatch charges: review the current account estimate against the existing Preview budget before apply. No cost estimate or AWS apply is performed by the helper.

## Operational boundaries

A successful plan is not a backup restore test, an alert-delivery test, a security review or a production release. External seller authentication, tenant identity/RBAC, production payment handling, live credentials, production capacity/failover and recovery objectives need their own release evidence. Do not enable real charges or real fulfilment from this Preview stack.

## Preview merchant identity

If the read-only preflight finds no suitable self-service merchant pool, configure a dedicated Cognito pool in the private Preview variables. Keep the existing owner pool configured for controlled provisioning.

```hcl
preview_merchant_identity = {
  origin        = "https://preview.zayvi.store"
  domain_prefix = "zayvi-preview-merchants-001961766018"
}
```

Confirm the domain prefix is available in Cognito. From the repo root, run `bash infra/scripts/preview-plan.sh --merchant-identity`. The scope accepts only creation of the four dedicated merchant Cognito resources. After reviewing and applying the saved plan, use the non-secret IDs from `terraform -chdir=infra/terraform output preview_merchant_identity` in the merchant preflight. The pool verifies email and registers `/api/owner/registration/callback` and `/api/merchant/auth/callback` on the exact Preview origin. For an existing merchant client, run the merchant preflight and check `preview_callback`. If the client still has the old owner sign-in callback or only has the signup callback, generate a separate saved plan:

```bash
bash infra/scripts/preview-plan.sh --merchant-callbacks
```

The scope permits just an in-place callback URL update on the merchant Cognito client. Review the saved plan in authenticated Preview, apply it, then rerun the merchant preflight. Skip this update when both merchant callbacks already match. The routes and session-specific MFA checks still need runtime activation.

### Switch the existing merchant pool to managed login

Review [Cognito Essentials pricing](https://aws.amazon.com/cognito/pricing/) before selecting the new tier. In the private Preview inputs, set `enable_preview_merchant_managed_login = true` alongside the existing merchant identity. Keep this setting in those inputs after apply. Generate a full saved plan from the repo root:

```bash
bash infra/scripts/preview-plan.sh --merchant-managed-login
```

The scope allows an in-place change from Lite to Essentials on the merchant pool and from classic hosted UI (version 1) to managed login (version 2) on its existing domain. Both changes are expected on the first run. If one update succeeds before an error, generate a fresh plan that covers the remaining change. Review the full saved plan before applying.

After apply, verify the pool tier and domain version. If the existing merchant client has no managed-login style, assign the default style with a separate [Cognito branding operation](https://docs.aws.amazon.com/cognito/latest/developerguide/managed-login-branding.html). Use the exact merchant pool and client IDs from `terraform -chdir=infra/terraform output preview_merchant_identity`. Run these commands in the authenticated Preview AWS session:

```bash
aws cognito-idp describe-managed-login-branding-by-client --region eu-west-2 \
  --user-pool-id "$merchant_pool_id" --client-id "$merchant_client_id" \
  --query 'ManagedLoginBranding.ManagedLoginBrandingId' --output text
```

If Cognito returns `ResourceNotFoundException` for that verified client, create the default style. If a style already exists, keep it.

```bash
aws cognito-idp create-managed-login-branding --region eu-west-2 \
  --user-pool-id "$merchant_pool_id" --client-id "$merchant_client_id" \
  --use-cognito-provided-values \
  --query 'ManagedLoginBranding.ManagedLoginBrandingId' --output text
```

Rerun the read-only merchant preflight after assigning the style. Its report checks for an Essentials or Plus pool, an active v2 domain on that pool and a style for the selected app client. The read session needs `cognito-idp:DescribeUserPoolDomain` and `cognito-idp:DescribeManagedLoginBrandingByClient` in addition to the existing preflight permissions. A failed check can mean the setting is missing or the current AWS session cannot read it.

Verify that the hosted merchant login renders, then test whether this pool returns [Cognito's signed authenticator MFA claims](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-step-up-authentication.html) after the first completed signup and a returning login. The tier, domain and style changes leave the app's merchant routes disabled. Verify current-session revocation and store onboarding when connecting the web runtime.

## Private merchant registration

The optional `preview_merchant_registration` configuration provisions the private Lambda, its `live` alias, a Preview-only Vercel role and a dedicated Secrets Manager endpoint. For a new self-service deployment, set `use_merchant_identity = true` inside `preview_merchant_registration` after creating the dedicated merchant pool. The default keeps the existing owner issuer. If the Lambda already exists, use the issuer migration below. Supply the existing proof secret ARN, Vercel team slug and the existing OIDC issuer mode (`team` or `global`) in private Preview inputs. The dedicated secret is named `zayvi/preview/merchant-registration-proof` and contains a randomly generated 32-byte key as 64 hexadecimal characters. Use the AWS-managed Secrets Manager key. Provision the matching value through protected web runtime settings when connecting the registration route.

From the repository root, build and review the initial full Preview plan:

```bash
bash infra/scripts/preview-plan.sh --merchant-registration
```

The scope accepts only creation of missing dedicated merchant resources. If an apply stops partway, preserve the existing state and generate a fresh plan. The review accepts the dedicated resources already in state only when they have no planned changes. Confirm the existing Cognito, commerce, database and notification resources have no planned changes. This infrastructure does not apply the registration SQL proposals, change the Cognito signup policy or enable routes. If rotating the proof key later, coordinate the web configuration and Lambda version rollout because existing Lambda instances cache the key for their lifetime.

### Switch an existing merchant Lambda to the signup pool

Once the merchant Cognito pool exists, set `use_merchant_identity = true` in the existing private `preview_merchant_registration` variables. If the merchant preflight already confirms the published alias has the correct issuer, no switch is needed.

```bash
bash infra/scripts/preview-plan.sh --merchant-issuer
```

This scope requires an in-place issuer change on the merchant Lambda and promotion of the newly published version to `live`. It blocks unrelated resources, changes to the function archive or infrastructure, and an unknown issuer. If the plan reports package drift, review that separately. After applying the reviewed saved plan in AWS Preview, rerun the merchant preflight against the signup pool and confirm the live alias reports the same issuer.

### Update the existing merchant Lambda code

After the merchant database migrations are verified, publish the new code while keeping the configured issuer. If both code and issuer need changing, review the code release first, then generate a fresh issuer plan from the new state.

```bash
bash infra/scripts/preview-plan.sh --merchant-code
```

This plan reviews the code hash change and the move of the `live` alias to the newly published version. Compare the planned `source_code_hash` with the archive digest before applying the saved plan. After applying, compare the deployed alias's `CodeSha256` with the same digest.

```bash
openssl dgst -sha256 -binary infra/terraform/zayvi-preview-merchant-registration.zip | openssl base64 -A
aws lambda get-function-configuration --region eu-west-2 \
  --function-name zayvi-preview-merchant-registration --qualifier live \
  --query '{version:Version,codeSha256:CodeSha256,state:State,update:LastUpdateStatus}' --output table
```

### Apply the merchant schema separately

Generate a scoped Preview plan with `bash infra/scripts/preview-plan.sh --merchant-db-bootstrap`. It enables the temporary database runner and selects the merchant database invocation. Review and apply the saved plan only from the authenticated London Preview environment. The invocation checksums and applies the reviewed merchant SQL as one batch. Re-running the same batch is a no-op. A partial checksum ledger or manually applied conflicting schema needs investigation before retrying.

The token migration can be applied on top of the eight previously deployed merchant migrations. A fresh database applies all nine together. The existing checksum and partial-ledger checks still apply. Verify both the bootstrap result and that the deployed merchant Lambda includes the returning sign-in operation before mounting its callback.

After verifying the merchant schema entries in the bootstrap result, turn off the merchant bootstrap and remove the temporary runner with a reviewed plan. Schema setup does not enable Cognito self-service signup or connect the web routes.


### Release the merchant token migration and Lambda together

Use this scope when the existing Preview database runner is still configured for the merchant invocation and both the bootstrap and merchant Lambda archives have changed. Keep `ZAYVI_MERCHANT_PREVIEW_ENABLED` unset in Vercel.

```bash
bash infra/scripts/preview-plan.sh --merchant-runtime-release
```

The plan must update only the two existing Lambda archives, replace the invocation for the same database and advance the merchant `live` alias. Review the full saved plan and compare both archive digests locally before applying. After apply, check for `merchant-registration/merchant-session-tokens.sql` in the bootstrap result and compare the live merchant Lambda code digest with the packaged archive. The invocation and alias rollout may run independently, so verify both before enabling web routes.

If a previous apply partly succeeded, inspect state and build a fresh plan for the remaining changes using the appropriate existing scope. Do not reuse a stale saved plan.

### Activate the Preview merchant workspace

First-product drafts use the existing catalogue tables and application database role. Deploy the merchant Lambda with the **merchant-code** plan above. Once the AWS live alias matches the packaged code, use an existing Preview merchant account to open **Store setup → Open store workspace**. Save one product and reload the workspace to verify it remains in the merchant’s catalogue as a draft. Delivery, payment setup and publishing remain separate.

### Brand the Preview merchant sign-in

1. Request and validate an ACM certificate for `login-preview.zayvi.store` in **US East (N. Virginia)**. Keep its ARN as `preview_merchant_login_certificate_arn` in your private Preview Terraform inputs. Keep the existing managed login flag enabled.
2. After the merchant Lambda release, run `bash infra/scripts/preview-plan.sh --merchant-branded-login`. Review and apply the saved plan containing the new custom domain. Read the DNS hostname and CloudFront target with `terraform -chdir=infra/terraform output -json preview_merchant_login_dns` and add the corresponding DNS record with your DNS provider.
3. In the dedicated Preview Cognito pool, update the merchant app client's existing managed-login style with the Zayvi logo and colours. Confirm the new HTTPS domain is available, then set `ZAYVI_MERCHANT_BRANDED_LOGIN=true` on Vercel for Preview branch `zayvi-admin-dashboard` and redeploy it. Verify registration, sign-in and sign-out using the new address. The flag defaults to the AWS-hosted address.

### Enable the Square Sandbox webhook

The Square receiver is behind Vercel Authentication. Use the existing Preview
API Gateway relay and its dedicated Vercel automation credential.

1. Use the private Preview Terraform variables from the current deployment,
   including the existing Cognito and merchant settings. Add
   `enable_preview_square_webhook = true` to those settings so future plans retain
   the route. Run `bash infra/scripts/preview-plan.sh --square-webhook`.
2. Apply the reviewed saved plan only if the scope check passes. It should update
   the existing webhook Lambda archive and create one Square POST route and its
   invoke permission. Read the public URL with
   `terraform -chdir=infra/terraform output -raw square_preview_webhook_url`.
3. In Vercel, set `SQUARE_SANDBOX_WEBHOOK_NOTIFICATION_URL` to that exact URL for
   Preview. Keep the Square subscription's signing key in
   `SQUARE_SANDBOX_WEBHOOK_SIGNATURE_KEY`. Deploy the receiver with these settings
   before changing the notification URL on the existing Square Sandbox subscription.
4. Send a Square test event and check the delivery logs for HTTP 200. Then finish
   a new UK Sandbox order without following Square's return link. Check that the
   matching order and its payment attempt show paid and captured in Zayvi.
