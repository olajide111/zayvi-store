# Billing, plans and permissions core (Team Two package: `billing`)

**Status:** Tested building blocks only. Nothing here charges anyone, talks to a payment provider, changes a database or is called by a live page yet.
**Code:** `lib/billing/` (on/off switch: `lib/billing/gate.ts`, see `docs/team-two/billing-hooks.md`) · **Tests:** `tests/billing-entitlements.test.ts`, `tests/billing-lifecycle.test.ts`, `tests/billing-webhooks.test.ts` (they run in `npm run test:store-access`).

## 1. What this is, in plain language

Before Zayvi can charge sellers, the server has to answer questions like "may this seller use this premium theme?", "may they publish?", "may they add another product?" and "what happens to their live shop if they stop paying?". The answers must come from the server, not the browser. This package provides those answers as small, tested rules.

It has four parts:

1. **Plans as data.** Free, Growth and Pro are described in one list (`lib/billing/plans.ts`): premium themes yes/no, maximum products, which markets (UK in GBP, Nigeria in NGN), custom domain, team seats. Prices are blank on purpose and every number is marked `TODO owner decision`. Changing a plan means changing that list (or, later, a database row), not code.
2. **Permission checks.** `canUseTheme`, `canSaveThemeDraft`, `canPublish`, `canEnableMarket`, `canAddProduct`, `canUseCustomDomain`, `canAddTeamSeat` and `canRender`. Each answer is either "allowed" or "denied" with a fixed code (for example `PREMIUM_THEME_NOT_IN_PLAN`) and a sentence a seller can read. The default answer is **no**: no plan, an unknown plan, an ended trial, an ended plan, a missing business id or a different business's record all get a denial.
3. **Subscription life cycle.** A subscription is always in one of six states: `trialing`, `active`, `past_due`, `grace`, `cancelled`, `expired`. Only the moves in one table are allowed. Every move adds one entry to a history that can only grow: who did it, when, and why. Repeating the same move (for example, a provider sending the same message twice) changes nothing.
4. **Payment-provider messages (webhooks).** One processor checks the signature, ignores repeats, rejects messages that are too old or dated in the future, finds the subscription through the provider's reference (never a business id written in the message), ignores messages older than one already applied, and then makes one recorded change. Processing the same messages in any order ends in the same state.

## 2. What happens when a seller downgrades or stops paying

This is the proposed policy. It is implemented as pure functions (`lib/billing/revocation.ts`, `canRender`) so it is the same everywhere.

| Situation | Live shop | New changes |
|---|---|---|
| Paying, or on a trial | Shows the published design | Allowed within the plan |
| Renewal failed (`past_due`, first few days) | Unchanged | Unchanged (provider is retrying) |
| Still unpaid (`grace`) | Keeps showing its current design | Only Free allowances; premium themes blocked with "a payment is overdue" |
| Downgraded to a plan without premium themes | Keeps showing the premium design for the **store grace period** | Cannot save or publish premium themes; free themes are fine |
| Store grace period over, plan still active | Shows the seller's content with a free theme; Zayvi prepares a **new draft** on a free theme with their brand name, headline, fonts, colours and motion, for them to review and publish | Within the plan |
| Plan ended and store grace over | Storefront paused | Choose a plan to continue |

Never, in any of these cases, is merchant content deleted. Earlier drafts, design versions, products, orders and the history are all kept, so upgrading again brings the premium design straight back. A premium design published *after* the downgrade gets no grace.

Admins reviewing designs, and sellers previewing premium designs privately, are not affected: these checks are for saving, publishing and the real storefront.

## 3. Decisions the owner must sign off

Nothing below is decided. The code uses placeholders so it can be tested.

1. **Prices** for Growth and Pro in GBP and NGN (currently blank), whether there are yearly prices, and whether premium themes are a subscription feature or a one-off licence.
2. **What each plan includes:** product limits (placeholder Free 25, Growth 500, Pro unlimited), number of markets (Free: one of UK or Nigeria), custom domain, team seats (1 / 3 / 10), and which paid plan includes premium themes.
3. **Trial length** (placeholder 14 days for paid plans) and whether a card is needed to start one.
4. **Durations:** days in `past_due` before `grace` (placeholder 3), payment grace (placeholder 7), store grace after losing a feature (placeholder 14), and which free theme is the fallback (placeholder `original`, "Zayvi Original").
5. **After a paid plan ends:** move the seller to Free automatically (recommended, recorded as a `system` change), or leave the store paused until they choose.
6. **Refunds:** for example no refund for part-months, pro-rata refunds on downgrade, refunds for annual plans, and who can approve them. Refunds must happen in the payment provider and arrive here as provider messages, never as a manual status edit.
7. **Tax:**
   - **UK VAT** on subscriptions sold to UK businesses (standard rate currently 20%; registration is compulsory above the VAT threshold), whether prices are shown including VAT, and VAT invoices.
   - **Nigeria VAT** (currently 7.5%) on services supplied to Nigerian customers, including non-resident digital-service rules, and whether Zayvi or the provider collects it.
   - A qualified accountant should confirm both before launch. This package does **not** calculate tax.
8. **Which payment provider** handles subscriptions in each market (existing project options include Stripe, Square, PayPal and Kredal). No new paid service is added by this package.

## 4. Proposed database changes (DOCUMENT ONLY, no migration added)

`database/migrations/0001_multi_tenant_foundation.sql` already has `platform_plans`, `tenant_subscriptions`, `plan_entitlements` and `tenant_entitlement_overrides`. The proposal extends those rather than replacing them.

```sql
-- 1. Status names: align with the state machine.
--    existing CHECK: ('trial','active','past_due','paused','cancelled','expired')
--    proposed:       ('trialing','active','past_due','grace','cancelled','expired')
--    migrate rows 'trial' -> 'trialing'; 'paused' has no equivalent (check for rows first).

ALTER TABLE tenant_subscriptions
  ADD COLUMN market_code char(2) NOT NULL DEFAULT 'GB' CHECK (market_code IN ('GB','NG')),
  ADD COLUMN trial_ends_at timestamptz,
  ADD COLUMN past_due_since timestamptz,
  ADD COLUMN grace_ends_at timestamptz,
  ADD COLUMN render_grace_started_at timestamptz,
  ADD COLUMN render_grace_ends_at timestamptz,
  ADD COLUMN render_grace_from_plan_id uuid REFERENCES platform_plans(id),
  ADD COLUMN last_provider_event_id text,
  ADD COLUMN last_provider_event_at timestamptz,
  ADD COLUMN last_provider_sequence bigint,
  ADD COLUMN version integer NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX tenant_subscriptions_provider_ref_idx
  ON tenant_subscriptions (billing_provider, provider_subscription_ref)
  WHERE provider_subscription_ref IS NOT NULL;
-- One current subscription per tenant (history lives in the event table):
CREATE UNIQUE INDEX tenant_subscriptions_one_current_idx
  ON tenant_subscriptions (tenant_id) WHERE status <> 'expired';

-- 2. Prices per market and currency (global reference data, read-only to tenants).
CREATE TABLE platform_plan_prices (
  plan_id uuid NOT NULL REFERENCES platform_plans(id) ON DELETE RESTRICT,
  market_code char(2) NOT NULL CHECK (market_code IN ('GB','NG')),
  currency_code char(3) NOT NULL CHECK ((market_code,currency_code) IN (('GB','GBP'),('NG','NGN'))),
  monthly_minor_units bigint CHECK (monthly_minor_units >= 0),   -- NULL = not decided
  price_status text NOT NULL CHECK (price_status IN ('decided','owner_decision_pending')),
  PRIMARY KEY (plan_id, market_code)
);
ALTER TABLE platform_plans ADD COLUMN trial_days integer NOT NULL DEFAULT 0,
  ADD COLUMN availability text NOT NULL DEFAULT 'offered' CHECK (availability IN ('offered','legacy'));
-- plan_entitlements feature_key values used by lib/billing:
--   themes.premium (enabled), catalogue.max_products (limit_value, NULL = unlimited),
--   markets.allowed (config: ["GB","NG"]), markets.max_enabled (limit_value),
--   domain.custom (enabled), team.seats (limit_value)

-- 3. Append-only subscription history (tenant-scoped, RLS like tenant_subscriptions).
CREATE TABLE billing_subscription_events (
  id bigserial PRIMARY KEY,
  tenant_id uuid NOT NULL,
  subscription_id uuid NOT NULL,
  sequence integer NOT NULL,
  action text NOT NULL CHECK (action IN ('created','status-changed','plan-changed','renewed')),
  from_status text, from_plan_id uuid, to_status text NOT NULL, to_plan_id uuid NOT NULL,
  actor_type text NOT NULL CHECK (actor_type IN ('merchant','platform-admin','provider','system')),
  actor_id text NOT NULL,
  effective_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  idempotency_key text NOT NULL,
  FOREIGN KEY (tenant_id, subscription_id) REFERENCES tenant_subscriptions(tenant_id, id),
  UNIQUE (subscription_id, sequence),
  UNIQUE (subscription_id, idempotency_key)
);
-- Append-only: the application role gets INSERT and SELECT only (no UPDATE/DELETE),
-- plus a BEFORE UPDATE OR DELETE trigger that raises an exception as defence in depth.

-- 4. Provider event ledger (idempotency store). Platform-level: the tenant is
--    not known until the event is matched, so only the narrow webhook role writes it.
CREATE TABLE billing_provider_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('applied','duplicate','ignored','rejected')),
  code text NOT NULL,
  subscription_id uuid,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, event_id)
);
```

The subscription update, the history insert and the ledger insert for one provider message must happen in **one transaction** (`UPDATE ... WHERE id = $1 AND version = $2`; zero rows means "retry"). Do not store raw payloads containing personal or card data.

Not yet handled by the code: `tenant_entitlement_overrides` (negotiated extras for one tenant). When needed, apply them to the plan's entitlements before calling the checks.

## 5. Where Team One must call the checks

All checks need: the tenant id from `withAuthorisedTenant` / `withAuthorisedStore` (never from the request body), the subscription loaded **by that tenant id** on the server, the catalogue and policy, and the server clock. Then return the denial's `code` and `message` (HTTP 402 or 403 for denials is a reasonable convention; 403 for `TENANT_MISMATCH`). I did not edit any of these files.

| Moment | File and function | Check to add |
|---|---|---|
| Draft save (server authority) | `infra/lambda/theme-drafts.js` → `queryThemeDrafts`, in the `save` branch inside `withTenant`, after `validateThemeDraft` and before the `INSERT INTO store_theme_versions` | `canSaveThemeDraft(subject, {tenantId, themeId: validated.theme.id}, createThemeTierResolver())` |
| Draft save (web route) | `app/api/admin/theme-drafts/route.ts` → `handle` (POST). Today platform-admin only; when sellers can save, map denials to a 402/403 response | Same check, or pass through the Lambda's denial |
| Seller theme studio | `app/platform/app/workspace/themes/` (currently preview only). The "Premium · Paid unlock coming later" label in `MerchantThemeGallery.tsx` is display only | Server action calls `canSaveThemeDraft`; UI may show `canUseTheme` result but must not rely on it |
| Publish / rollback | `infra/lambda/theme-releases.js` → `queryThemeRelease`, `save` branch, after loading and validating `target.rows[0].config`, before `INSERT INTO store_theme_releases` | `canPublish(subject, {tenantId, themeId: config.themeId, markets: <store enabled markets from DB>, productCount: <live products from DB>}, tiers)`. Rollback to a premium version is a publish and is checked the same way |
| Publish (web route) | `app/api/admin/theme-release/route.ts` → `handle` (POST) | Surface the Lambda denial |
| Content publish | `lib/merchant-preview-content-db.ts` → `saveMerchantPreviewContent` when `input.publish` (called from `createPrivateMerchantContent` in `lib/owner-store-summary-rpc.ts`) | `resolveEntitlements(subject)` must be allowed |
| Storefront render | `app/page.tsx` → `Home`, after `resolveReleasedTheme(response.data)`; better, in `infra/lambda/theme-releases.js` GET path so the API returns the decision | `canRender(subject, {tenantId, themeId, publishedAt}, tiers)`: `published` / `published-in-grace` → render release; `free-fallback` → render with `policy.fallbackFreeThemeId`; `unavailable` → existing "Store preview is not ready" page |
| Revocation job | New scheduled job (no file yet) | `advanceSubscriptionClock` then `planStoreAfterEntitlementChange`; on `prepare-free-draft`, save `buildFreeReplacementDraft(...)` as a new `store_theme_versions` row marked for review. Never delete rows |
| Add product | `lib/owner-store-summary-rpc.ts` → `createPrivateMerchantFirstProduct` (`create` and `add` handlers), or `lib/merchant-first-product-db.ts` → `createFirstMerchantProduct` / `addMerchantDraftProduct` | `canAddProduct(subject, <count of tenant_catalogue_products for this store>)`, in the same transaction |
| Enable market | `infra/lambda/storefront-markets.js` → `queryStorefrontMarkets` (`save` branch, before the UPDATE); web route `app/api/admin/markets/storefront/route.ts` → `PATCH` | `canEnableMarket` for each newly enabled market, against the markets already stored |
| Billing webhook | New route, e.g. `app/api/billing/webhooks/[provider]/route.ts` (pattern: `app/api/payments/kredal/webhook/route.ts`) | `processBillingWebhook` with a real signature verifier (HMAC over the raw body as in `lib/kredal-signature.cjs`) and database adapters; return `outcome.httpStatus` |

The Lambda files are CommonJS and already `require` TypeScript from `lib/` (bundled); `lib/billing` has no Next.js or Node-only imports, so the same approach works.

## 6. How to use it (developers)

```ts
import {canPublish, createThemeTierResolver, DEFAULT_BILLING_POLICY, DEFAULT_PLAN_CATALOGUE} from "@/lib/billing";

const decision = canPublish(
  {tenantId: context.tenantId, subscription, catalogue: DEFAULT_PLAN_CATALOGUE, policy: DEFAULT_BILLING_POLICY, now: new Date().toISOString()},
  {tenantId: context.tenantId, themeId, markets: enabledMarkets, productCount},
  createThemeTierResolver(),
);
if (!decision.allowed) return {status: 402, code: decision.code, message: decision.message};
```

Theme tiers come from the existing registry: `premium: true` → premium, `reviewOnly: true` → review-only (never usable by sellers), everything else → standard.

`lib/billing/in-memory-ports.ts` is for tests only and is deliberately not exported from `lib/billing/index.ts`.

## 7. Limits

- No provider adapter, parser, database adapter, route or scheduled job is included.
- The plan catalogue and policy are in code as placeholders; production should load them from the tables above.
- Tax, invoices, refunds, proration and currency conversion are not handled.
- Provider events are treated as full snapshots of the subscription (status, plan, period end). A provider that only sends partial events needs its parser to fetch or rebuild the snapshot.
- The out-of-order rule is "newest provider event wins" (by provider sequence, then time). Events older than the configured stale window are rejected and must be reconciled from the provider's dashboard or API.
