# Billing hooks: the safe on/off switch for plan checks (Team Two package: `billing-hooks`)

**Status:** Switch and tests added. **Default is OFF.** With the switch off, nothing anywhere in Zayvi behaves differently from before.
**Code:** `lib/billing/gate.ts` (exported from `lib/billing`) · **Tests:** `tests/billing-hooks.test.ts` (runs in `npm run test:store-access`).
**Builds on:** `docs/team-two/billing.md` (the plan rules themselves).

## 1. What changed, in plain language

The billing package already knew the rules ("a Free plan cannot use premium themes", "a lapsed plan cannot publish"), but nothing in the live site asked it. This package adds **one switch** that decides whether those rules are ignored, watched, or applied, plus ready-to-paste instructions for the places that should ask.

The switch is an environment setting called `ZAYVI_BILLING_ENFORCEMENT`. It has three positions:

| Setting | What sellers see | What happens behind the scenes |
|---|---|---|
| `off` (default, also when unset or misspelt) | Exactly what they see today | Nothing. No plan is looked up, nothing is checked, nothing is logged |
| `shadow` | Exactly what they see today | Zayvi checks the plan and, if the answer would have been "no", writes one short line to the server log. Nobody is blocked |
| `enforce` | A clear message ("This is a premium theme. Your current plan includes the standard themes only.") when the plan does not allow the action | The action is refused with HTTP 402 (plan or payment) or 403 (wrong business / never allowed) |

**Safety catch:** `enforce` only blocks once a real subscription store has been connected. Until then, `enforce` quietly behaves like `shadow` and writes one warning saying the store is not configured. So nobody can lock every seller out by switching it on too early.

**I did not set the switch anywhere.** Environment settings are set by the owner or Team One in their own hosting (Vercel and AWS Lambda). Team Two must not touch them.

### Recommended order

1. **Ship with the switch off** (do nothing). Nothing changes.
2. **Turn on `shadow` in Preview only.** Read the server logs for `[zayvi-billing]` lines to see who *would* have been refused and why. Fix any surprises (wrong plan limits, missing subscriptions) before anyone is affected.
3. **Turn on `enforce` only after** (a) the subscription table and a database-backed loader exist, (b) the payment-provider webhook route is live and keeping subscriptions up to date, and (c) shadow logs look right. Try it in Preview first, then production.
4. To back out at any time, set it to `off` (or remove it). No data is changed by any mode.

## 2. What the log line looks like

One line per would-be refusal, for example:

```
[zayvi-billing] {"event":"billing_gate_would_deny","mode":"shadow","applied":"shadow","check":"canSaveThemeDraft","code":"PREMIUM_THEME_NOT_IN_PLAN","tenant":"t_1a2b3c4d","subscriptionStore":"configured"}
```

- `tenant` is a short scrambled label of the business id, enough to tell businesses apart in logs, never the full id.
- No names, emails, tokens, subscription ids, provider references or request contents are ever logged.
- `subscriptionStore: "not-configured"` means no subscription store is connected yet, so every check says `MISSING_SUBSCRIPTION`. That is expected until step 3 above.
- With `enforce` but no store, one extra line `billing_gate_store_not_configured` appears once per server instance.

## 3. Which routes were hooked, and why none of the three web routes were

The task asked me to hook three web routes, but only if each has a **trustworthy business (tenant) id from the server-side session**, never from the request. None of them do, so I did **not** edit them:

| Route | Who can call it today | Why it was not hooked |
|---|---|---|
| `app/api/admin/theme-drafts/route.ts` POST | Platform admin only (`hasAdminSession`, one shared admin password) | The admin cookie is not tied to any business. The business is chosen inside the AWS Lambda (`infra/lambda/index.js` → `withTenant`, from the Lambda's own `TENANT_SLUG` setting). The web route never knows the tenant id |
| `app/api/admin/theme-release/route.ts` POST | Platform admin only | Same as above. Also, the request only contains a `versionId`; which theme that version uses (needed to know if it is premium) is only known inside the Lambda after it loads the saved version |
| `app/api/admin/markets/storefront/route.ts` PATCH | Platform admin only | Same as above. Also, "markets already switched on" must be read from the database, which only the Lambda does |

Hooking them with a made-up or body-supplied business id would either check the wrong business or let a request choose its own business, so the right places are the **Lambda functions** (which hold the verified tenant id inside the database transaction), listed below for Team One. When sellers get their own signed-in theme or market pages (tenant-scoped sessions through `withAuthorisedStore`), the same snippets apply there.

## 4. For developers

### The helper

```ts
import {runBillingGate, canSaveThemeDraft, createThemeTierResolver} from "@/lib/billing";

const gate = await runBillingGate({
  tenantId,                       // from verified server context ONLY
  checkName: "canSaveThemeDraft", // short, stable, appears in logs
  check: (subject) => canSaveThemeDraft(subject, {tenantId, themeId}, createThemeTierResolver()),
  subjectLoader: loadSubscription, // optional; default = "not configured" stub (never blocks)
  // mode, catalogue, policy, now, onShadow are optional (env, placeholder catalogue/policy, server clock, console.warn)
});
if (!gate.allowed) return NextResponse.json(gate.body, {status: gate.status}); // {error, code, message}
```

- `off`: returns `{allowed: true}` immediately. The loader and the check are not called.
- `shadow`: always `allowed: true`; logs one line if the check said no.
- `enforce` + real loader: `allowed: false` with `status` 402/403 and `body: {error, code, message}` using the stable codes from `lib/billing/decisions.ts`. Missing or unknown subscription = refused (the core is deny-by-default). If the loader throws, it is refused with 503 `BILLING_UNAVAILABLE` (fail closed, retryable); in shadow it is only logged.
- `enforce` + default stub: behaves as shadow and warns once.
- The 402/403 choice for every code is in `BILLING_DENIAL_HTTP_STATUS` (a new code will not compile until it is given one).
- `canEnableMarkets(subject, requested, currentlyEnabled)` checks only markets being switched **on**; switching markets off is always allowed.
- Place the gate **after** authentication and input validation and **before** any write. Inside a database transaction, place it before the INSERT/UPDATE so a refusal rolls nothing forward.

### The subscription loader (to build later)

```ts
import type {SubscriptionLoader} from "@/lib/billing";
// Must look up by the verified tenant id only. Return null when the tenant has no subscription.
export const loadSubscription: SubscriptionLoader = async (tenantId) => /* SELECT ... WHERE tenant_id = $1 */ null;
```

It needs the `seller_subscriptions` table proposed in `docs/team-two/billing.md` section 4. I did not add a migration or any database query.

### Remaining hook points for Team One

I did not edit any of these files (Team One has open branches on them). All snippets assume `const billing = require('../../lib/billing')` in Lambdas (they are bundled and already `require` TypeScript from `lib/`), and a `loadSubscription` loader built on `tx` once the table exists. Until then, leave `subjectLoader` out: the gate never blocks.

In the Lambdas, return a refusal the same way existing errors are returned:

```js
function billingError(gate) {
  return Object.assign(new Error(gate.body.message), {statusCode: gate.status, code: gate.body.code});
}
```

(The existing handler returns `{error: message}`; if the code should reach the browser, add `code` to that error body in the handler.)

**1. Lambda draft save** — `infra/lambda/theme-drafts.js` → `queryThemeDrafts`, `save` branch inside `withTenant`, after `validateThemeDraft`, before `INSERT INTO store_theme_versions`:

```js
const gate = await billing.runBillingGate({
  tenantId, checkName: 'canSaveThemeDraft',
  check: (s) => billing.canSaveThemeDraft(s, {tenantId, themeId: validated.theme.id}, billing.createThemeTierResolver()),
  // subjectLoader: (id) => loadSubscription(tx, id),
});
if (!gate.allowed) throw billingError(gate);
```

**2. Lambda publish and rollback** — `infra/lambda/theme-releases.js` → `queryThemeRelease`, `save` branch, after `validateThemeDraft({themeId: config.themeId, ...})` (and the rollback check), before `INSERT INTO store_theme_releases`. Rollback to a premium version counts as a publish:

```js
const markets = (await tx.query(`SELECT storefront_market_codes FROM stores WHERE tenant_id=$1 AND id=$2`, scope)).rows[0]?.storefront_market_codes ?? [];
const productCount = /* count live products for this store, same transaction */ 0;
const gate = await billing.runBillingGate({
  tenantId, checkName: 'canPublish',
  check: (s) => billing.canPublish(s, {tenantId, themeId: config.themeId, markets, productCount}, billing.createThemeTierResolver()),
});
if (!gate.allowed) throw billingError(gate);
```

**3. Lambda market settings** — `infra/lambda/storefront-markets.js` → `queryStorefrontMarkets`, `save` branch inside `withTenant`, before the `UPDATE stores`:

```js
const current = (await tx.query(`SELECT storefront_market_codes FROM stores WHERE tenant_id=$1 AND slug='main' AND status='active' FOR UPDATE`, [tenantId])).rows[0]?.storefront_market_codes ?? [];
const gate = await billing.runBillingGate({
  tenantId, checkName: 'canEnableMarket',
  check: (s) => billing.canEnableMarkets(s, enabledMarkets, current),
});
if (!gate.allowed) throw billingError(gate);
```

**4. Add product** — `lib/owner-store-summary-rpc.ts` → `createPrivateMerchantFirstProduct`, inside the `create` and `add` callbacks (they receive the verified `context`), before calling `createFirstMerchantProduct` / `addMerchantDraftProduct`:

```ts
const {rows} = await client.query(`SELECT count(*)::int AS n FROM tenant_catalogue_products WHERE tenant_id=$1 AND store_id=$2`, [context.tenantId, context.store.id]);
const gate = await runBillingGate({tenantId: context.tenantId, checkName: 'canAddProduct', check: (s) => canAddProduct(s, rows[0].n)});
if (!gate.allowed) return {billingDenied: gate.body, status: gate.status}; // map to the operation's existing error shape
```

(Check the real product table and store column names before using the count query.)

**5. Content publish** — `lib/merchant-preview-content-db.ts` → `saveMerchantPreviewContent`, only when `input.publish` is true, before the `UPDATE`:

```ts
if (input.publish) {
  const gate = await runBillingGate({tenantId: context.tenantId, checkName: 'resolveEntitlements', check: (s) => { const r = resolveEntitlements(s); return r.allowed ? {allowed: true} : r; }});
  if (!gate.allowed) return {billingDenied: gate.body, status: gate.status};
}
```

**6. Storefront render (`canRender`)** — best in `infra/lambda/theme-releases.js` GET path (so the API returns the decision), otherwise `app/page.tsx` after `resolveReleasedTheme(...)`. Rendering is never "blocked"; it picks what to show, so use the mode directly:

```ts
const mode = billingEnforcementMode();
if (mode !== 'off') {
  const sub = await loadSubscription(tenantId); // skip entirely while no store is configured
  const render = canRender({tenantId, subscription: sub, catalogue: DEFAULT_PLAN_CATALOGUE, policy: DEFAULT_BILLING_POLICY, now: new Date().toISOString()},
    {tenantId, themeId, publishedAt}, createThemeTierResolver());
  if (render.mode !== 'published' && render.mode !== 'published-in-grace') {
    console.warn(`[zayvi-billing] ${JSON.stringify({event: 'billing_render_would_change', mode, check: 'canRender', code: render.code, tenant: tenantLogLabel(tenantId)})}`);
    if (mode === 'enforce' /* and a real loader is configured */) {
      // 'free-fallback' → render the same content with render.fallbackThemeId
      // 'unavailable'   → existing "Store preview is not ready" page
    }
  }
}
```

**7. Revocation job** (new scheduled job, no file yet) — gate the whole job on the mode, never delete anything:

```ts
if (billingEnforcementMode() === 'enforce') {
  const subject = {tenantId, subscription: sub, catalogue, policy, now};
  const plan = planStoreAfterEntitlementChange(subject, {tenantId, themeId, publishedAt}, createThemeTierResolver());
  // save advanceSubscriptionClock(sub, now, {catalogue, policy}) with the repository's version check
  // 'prepare-free-draft' → save buildFreeReplacementDraft(...) as a NEW store_theme_versions row for review
} // in shadow: log the planned action with tenantLogLabel(tenantId) only
```

**8. Billing webhook route** (new, e.g. `app/api/billing/webhooks/[provider]/route.ts`; pattern: `app/api/payments/kredal/webhook/route.ts`) — this keeps subscriptions up to date and is **not** behind the switch; it must exist and be verified before `enforce` is used:

```ts
const rawBody = await request.text();
const outcome = await processBillingWebhook({rawBody, headers: Object.fromEntries(request.headers)}, deps /* real verifier, database ledger and repository */);
return NextResponse.json({status: outcome.status, code: outcome.code}, {status: outcome.httpStatus});
```

Use `processBillingWebhook` as documented in `docs/team-two/billing.md` with a real HMAC verifier over the raw body (see `lib/kredal-signature.cjs`). Never use `lib/billing/in-memory-ports.ts` in a route or Lambda.

## 5. Limits

- No route or Lambda calls the gate yet (see section 3). Turning the switch on today changes nothing until Team One adds the hooks above.
- No subscription store exists, so `shadow` will report `MISSING_SUBSCRIPTION` for every check until a loader is connected.
- Plan limits and prices are still placeholders (`TODO owner decision` in `lib/billing/plans.ts`).
- The one-time "store not configured" warning is per server instance, so several may appear across Lambda or serverless instances.
- The log label is a short non-cryptographic hash for telling businesses apart; it is not meant to be secret, only to avoid writing full ids in logs.
