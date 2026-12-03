# Theme rollback — map, planner and schema proposal

Package: `rollback` · Branch: `team2/rollback` · Written 3 December 2026 by Team Two

## In plain language

- **A basic rollback already exists, but only for Preview testing.** The plan said rollback was missing. That is not quite right. The Preview release screen (`/admin/themes/releases`) can already put an earlier design back live. It does this by adding a new history entry, so nothing is deleted. It is switched off by default and only works for the platform administrator on the Preview server.
- **It is not ready for real sellers.** It does not know who the seller is or what role they have. It does not check whether the seller has paid for a premium theme. It records no review result for a release. It accepts any earlier release, even one that should not come back.
- **What Team Two added:** a "rollback planner" (`lib/theme-rollback.ts`). It decides whether a rollback is allowed and describes the one new history entry to write. It only lets the store owner roll back their own store. It refuses premium themes the store can no longer use. It never restores a release that was blocked or never reviewed. If the earlier design links to products that have since been removed, it stops and lists them. It refuses to act if someone else changed the theme in the meantime. If a request is sent twice, it is recorded only once.
- **It is not switched on anywhere.** The live release code is unchanged. To use the planner, the database needs four small additions (below). Team One must add them as a migration, together with seller identity and a premium-entitlement service.
- **Two existing gaps found (not fixed):** the existing theme draft and release tests are not run by CI. Premium publishing is not blocked on the server.

## 1. How a design becomes live today

```
Studio editor ──save──▶ /api/admin/theme-drafts ──▶ Lambda /theme-drafts ──▶ store_theme_versions (new immutable row)
                                                                                    │
Release screen ──publish/rollback──▶ /api/admin/theme-release ──▶ Lambda /theme-release
                                                                    ├─ store_theme_releases (pointer: UPDATE)
                                                                    └─ store_theme_release_events (INSERT only)
Homepage / /admin/themes/released ◀── reads pointer + version config (Preview flag only)
```

| Step | What happens | Where |
|---|---|---|
| 1. Pick a theme | Setup saves a preferred theme and appearance on the store (`stores.setup_profile`). This is a preference, not a release. | `0029_store_setup.sql`, `infra/lambda/store-setup.js` |
| 2. Save a design | Admin-only. The draft is validated, then a NEW row is inserted with `version_number = latest + 1`. The client must send `baseVersion`; a mismatch returns 409. The store row is locked (`FOR UPDATE`) so two saves cannot pick the same number. | `app/api/admin/theme-drafts/route.ts`, `infra/lambda/theme-drafts.js`, `lib/theme-draft.ts` |
| 3. Versions are immutable | A database trigger rejects UPDATE and DELETE on `store_theme_versions`. Migration 0030 grants the app SELECT and INSERT only. | `0002_storefront_theme_versions.sql`, `0030_theme_draft_access.sql` |
| 4. Publish | Admin-only, Preview-only (`THEME_RELEASE_MODE=preview` and function `zayvi-preview-api`). The client sends `{action:'publish', versionId, expectedReleaseId, reason}`. The Lambda locks the store row and checks `expectedReleaseId` equals the current pointer (409 otherwise). It re-validates the saved design, then upserts the pointer and inserts a `publish` event. Re-sending the current version writes nothing. | `lib/theme-release.ts`, `infra/lambda/theme-releases.js`, `app/admin/themes/releases/page.tsx` |
| 5. Rollback (exists) | The same endpoint with `action:'rollback'`. Extra check: the chosen version must appear in an earlier release event. The pointer then moves, and a new `rollback` event is inserted. The person chooses the version; nothing picks "the previous good one". | same files; UI guard in `lib/theme-release-review.ts` (`releaseActionBlocked`) |
| 6. Render | The homepage uses the release only when `ZAYVI_PREVIEW_THEME_STOREFRONT=enabled` and `VERCEL_ENV=preview`. | `lib/released-theme.ts`, `app/page.tsx`, `app/admin/themes/released/page.tsx` |

### What is stored

- `store_theme_versions`: `id, tenant_id, store_id, version_number, schema_version, template_family, config (jsonb: {kind:'studio-draft', themeId, draft}), created_by (always NULL today), created_at`. Immutable.
- `store_theme_releases`: one row per store: `theme_version_id, published_by (NULL today), published_at`. Mutable pointer.
- `store_theme_release_events`: `id, theme_version_id, action ('publish'|'rollback'), actor_membership_id (NULL today), reason, created_at`. Append-only by permission only (app has SELECT/INSERT). There is **no trigger**, so the table owner could still edit or delete rows.

All three tables have forced tenant row-level security (`app.tenant_id`). The Lambda always works on the tenant's `main` store.

### What events are recorded

Only `publish` and `rollback`, each with a free-text note. There is no actor, no review result, no link from a rollback to the release it restored, no request key and no order number apart from `created_at`.

## 2. Gaps against the repo plan

| Plan requirement | Today | Status |
|---|---|---|
| Immutable server drafts | Trigger + insert-only grant + tests (`tests/theme-drafts.test.ts`) | Done (Preview) |
| Selected appearance | `setup_profile` preference, handed to studio | Done (separate from releases) |
| Preview | Preview-only release renderer behind two flags | Done (Preview) |
| Publish | Admin-only Preview endpoint | Partial: no seller identity, role or entitlement |
| Rollback | Admin-only, user picks any previously released version | Partial: see planner below |
| Release events | Append-only by grant; actor always NULL | Partial |
| Concurrent edit protection | Drafts: base version + row lock. Releases: expected pointer ID + row lock | Partial; see ABA issue below |
| Unauthorised premium publishing blocked | Not on the server | **Missing** |

## 3. Where rollback plugs in

The planner sits between "load release history" and "write the new event" inside the Lambda transaction (`infra/lambda/theme-releases.js`, after the `FOR UPDATE` on the store row):

1. Resolve the caller from the seller session: tenant, membership ID, role, active (`lib/tenant-access.ts` already resolves memberships; the release endpoint does not use it yet).
2. Load the events and the pointer's `release_sequence` for the store, mapped to `ReleaseHistory`.
3. Call `planThemeRollback(history, caller, request, deps)` with an entitlement port and a product port.
4. If `kind === 'already_applied'`, return the existing event and write nothing.
5. Otherwise, in the same transaction, run `UPDATE store_theme_releases SET theme_version_id=$target, release_sequence=$next, published_by=$actor, published_at=now() WHERE tenant_id=$1 AND store_id=$2 AND release_sequence=$expected`. Only if exactly one row changed, insert `plan.event`. If zero rows changed, return 409. `appendReleaseEvent` is the in-memory reference for this rule.
6. Show `plan.skipped` and `plan.warnings` to the person before the final confirm, and include `plan.summary` in the confirmation.

## 4. The planner (`lib/theme-rollback.ts`)

Pure TypeScript, no imports, no database or network. Ports are injected.

- `planThemeRollback(history, caller, request, deps)`: returns `{kind:'planned', event, targetEvent, fromEvent, nextReleaseSequence, skipped, warnings, summary}` or `{kind:'already_applied', event}`. Otherwise it throws `ThemeRollbackError` with a `code`, an HTTP-style `status` and a plain-language `message`.
- Check order: request shape → history consistency → caller (same tenant and store, active membership, role in `allowedRoles`, default `['owner']`) → idempotent repeat by `idempotencyKey` → stale `expectedReleaseSequence` (409) → choose target → entitlement → removed products.
- **Target choice:** walk back from the newest earlier release. Skip any release with the same content as the current one. Take the first release with `reviewStatus:'approved'`. Blocked, unreviewed or unknown releases are skipped and listed in `skipped`. An explicit `targetEventId` that is not approved is refused (`target_not_known_good`).
- **Entitlement:** `deps.entitlements.checkTheme` must return `'allowed'`. `'denied'`, `'unknown'`, an error or any other value all refuse (`entitlement_denied`). The planner does not silently go further back past a revoked theme, because that would restore something the person did not expect.
- **Removed products:** if the target references products and `deps.products` reports any as unavailable, the planner refuses (`products_removed`, with the IDs). The person can still go ahead with `acknowledgeRemovedProducts:true`, and the plan then carries a warning. No product port means "cannot check" and the rollback is held.
- **Append-only:** the plan describes one new frozen `rollback` event (`rollbackOfEventId` points at the restored release). The input history is never changed. `appendReleaseEvent(history, event, expectedSequence)` returns a new history with the event added. It rejects stale sequences and reused keys.
- **First release:** no events, or only one distinct design, gives `nothing_to_roll_back`.

Tests: `tests/theme-rollback.test.ts` (10 tests, registered in `scripts/test-store-access.mjs`).

**Limits:** not wired into any route or UI. Studio drafts reference no products today, so the product check only becomes active once themes link products. Not tested against PostgreSQL.

## 5. Schema proposal for Team One (not a migration)

The planner needs four things the database does not store. Suggested migration `0033_theme_release_rollback.sql`:

```sql
BEGIN;
-- (a) Compare-and-swap counter on the pointer.
ALTER TABLE store_theme_releases ADD COLUMN release_sequence bigint NOT NULL DEFAULT 0 CHECK (release_sequence >= 0);

-- (b) Ordered, reviewable, idempotent, linked events.
ALTER TABLE store_theme_release_events
  ADD COLUMN sequence bigint,
  ADD COLUMN review_status text NOT NULL DEFAULT 'unknown'
    CHECK (review_status IN ('approved','blocked','unreviewed','unknown')),
  ADD COLUMN rollback_of_event_id uuid REFERENCES store_theme_release_events(id) ON DELETE RESTRICT,
  ADD COLUMN idempotency_key text CHECK (idempotency_key IS NULL OR length(idempotency_key) BETWEEN 1 AND 200),
  ADD COLUMN referenced_product_ids uuid[] NOT NULL DEFAULT '{}';
-- Backfill existing Preview events in time order, then enforce.
UPDATE store_theme_release_events e SET sequence = o.n
  FROM (SELECT id, row_number() OVER (PARTITION BY tenant_id, store_id ORDER BY created_at, id) AS n
        FROM store_theme_release_events) o WHERE e.id = o.id;
ALTER TABLE store_theme_release_events ALTER COLUMN sequence SET NOT NULL,
  ADD CONSTRAINT store_theme_release_events_sequence_positive CHECK (sequence > 0);
CREATE UNIQUE INDEX store_theme_release_events_sequence_uq ON store_theme_release_events(tenant_id, store_id, sequence);
CREATE UNIQUE INDEX store_theme_release_events_idem_uq ON store_theme_release_events(tenant_id, store_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
UPDATE store_theme_releases r SET release_sequence = COALESCE(
  (SELECT max(sequence) FROM store_theme_release_events e WHERE e.tenant_id = r.tenant_id AND e.store_id = r.store_id), 0);

-- (c) Make "append-only" a database rule, not only a grant.
CREATE FUNCTION reject_store_theme_release_event_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Theme release events are append-only'; END; $$;
CREATE TRIGGER store_theme_release_events_append_only BEFORE UPDATE OR DELETE ON store_theme_release_events
  FOR EACH ROW EXECUTE FUNCTION reject_store_theme_release_event_mutation();
COMMIT;
```

The UPDATE statements in (b) run before the trigger in (c) exists, so the backfill is allowed. No new grants are needed; 0031 already grants what the steps in section 3 use.

**Team One must also:**

1. **Package the migration for AWS.** Add the file under `database/migrations/`; the bootstrap applies that folder once it is packaged. Also add a readiness entry and probe next to the 0031 entry in `infra/lambda/index.js`.
2. **Record a review result on every publish.** Today there is no theme review gate. Decide what counts as `approved` (for example, server validation passed AND the person confirmed the final review panel).
3. **Decide about existing Preview events.** After the backfill they are `unknown`, so the planner will not auto-restore them.
4. **Write the caller's membership.** Fill `actor_membership_id` and `published_by` from seller identity instead of the shared platform-admin session.
5. **Provide a server entitlement service** behind `ThemeEntitlementPort`. Until billing exists, a safe adapter is: free themes `allowed`, premium `unknown` (blocked). The owner should confirm this.
6. **Optionally add a `theme.publish` permission** to `lib/tenant-permissions.ts`. The planner currently restricts rollback to `owner` (configurable via `allowedRoles`).

## 6. Checks requested (reported, not fixed)

**Concurrent edit protection exists, with one weakness.**

- Drafts: `baseVersion` compare plus `SELECT ... FOR UPDATE` on the store row (`infra/lambda/theme-drafts.js`). This is tested in `tests/theme-drafts.test.ts` ("reject stale saves").
- Releases: `expectedReleaseId` compare plus row lock (`infra/lambda/theme-releases.js`). This is tested in `tests/theme-release.test.ts` (stale pointer gives 409). Client recovery is tested in `tests/theme-release-review.test.ts`.
- **Weakness (ABA):** the release check compares the version ID, not a counter. Take the sequence publish A → publish B → rollback A. A tab that loaded while A was first live still passes the check, so its write goes through even though two releases happened in between. The `release_sequence` proposal fixes this.

**These tests are not run by CI.** `tests/theme-drafts.test.ts`, `tests/theme-release.test.ts` and `tests/theme-release-review.test.ts` are not listed in `scripts/test-store-access.mjs` or `scripts/test-storefront.mjs`. Neither are eight other theme tests (`theme-registry`, `theme-catalogue`, `theme-draft-session`, `theme-merchant-content`, `theme-preview-engine`, `theme-studio-initial`, `storefront-theme-directions`, `original-theme.test.tsx`). When run by hand on this branch, the three draft/release files pass (11/11). Registering them is a one-line change for Team One.

**Unauthorised premium publishing is not blocked on the server.**

- `lib/theme-release.ts`, `infra/lambda/theme-releases.js` and `app/api/admin/theme-release/route.ts` do not check whether a theme is premium.
- Today only the platform admin can call these routes, so no seller can publish anything. That is the only protection.
- The premium lock is UI-only (`components/themes/ThemeStudio.tsx`, `premiumLocked`). The docs say so (`docs/storefront/theme-system-and-merchant-customisation.md`: "not a paid entitlement implementation").
- No test covers premium blocking on publish. Server entitlements are listed as remaining work in `docs/reviews/remaining-work-packages.md`.
