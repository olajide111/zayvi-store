# Team One and Team Two: who does what (4 December 2026)

Plain language first. Developer detail follows each section.

**The set-up.** Team One is the Zayvi developers. Team Two is Claude, working for the owner. Team Two works only on `team2/*` branches and merges only into `zayvi-admin-dashboard`, only after Zayvi's own checks (type-check, full build, security and domain tests) pass. Team Two does not touch `main`, production, Vercel, AWS, DNS, payment accounts, environment variables, database migrations or Terraform. Nothing here is live: `main` is still b4a1533 (20 Nov).

## 1. What Team Two has done so far

| Pull request | What it did |
| --- | --- |
| #186 | Upgraded Next.js 16.2.0 to 16.5.0 (the old version had dozens of published advisories, including proxy bypasses; `npm audit` is now clean). Added baseline security headers (no CSP yet). |
| #187 | Added, as new code: product discovery, scoring and forecasting (`lib/discovery/`); billing and permissions core (`lib/billing/`); theme rollback planner (`lib/theme-rollback.ts`); a real-data acceptance suite for all 31 themes; SEO basics (`app/robots.ts`, `app/sitemap.ts`, product JSON-LD, search indexing OFF unless `ZAYVI_SEO_INDEXING=enabled`); a cost model (`lib/cost/`). |
| #188 | Accessibility and visual QA report for 31 themes plus the Default Store, and a rerunnable script (`tools/team-two-qa/`). |
| #189 | Fixed what the suite and QA found: all 31 themes now pass the acceptance suite (one `main` landmark, one Naira formatter, no broken photo, no builder text shown to shoppers); contrast, overflow and tap-target fixes; Fashion Showroom bag announcement; admin login hardening (lockout, constant-time check, optional `ZAYVI_ADMIN_SESSION_EPOCH`); 19 tests that never ran in CI now run, plus a guard that fails if a test file is left unregistered. |
| This one (batch 3) | A billing on/off switch (`ZAYVI_BILLING_ENFORCEMENT`, off by default) with a hook guide; a read-only "Ranked view" for discovery (Admin, Insights, Discovery Ranking). |

Notes for each item are in `docs/team-two/`.

## 2. How to avoid clashing with Team Two

**Do this first (important).** Several shared files changed: `package.json` and `package-lock.json` (Next.js 16.5.0), `next.config.ts`, `app/layout.tsx`, `app/product/[id]/page.tsx`, `scripts/test-store-access.mjs`, `scripts/test-storefront.mjs` and `.github/workflows/domain-security-tests.yml` (`fetch-depth: 0`). Any `codex/*` branch cut earlier will conflict on some of these. Merge the latest `zayvi-admin-dashboard` into your branch before opening a PR.
- In the two test scripts, keep BOTH lists of tests. Add your new test files at the END of each list.
- Every `tests/*.test.ts(x)` file must now be registered in one of the two scripts, or listed in the `EXCLUDED` list in `tests/ci-test-coverage.test.ts` with a reason. CI fails otherwise.
- For `package-lock.json`, take the latest dashboard version and run `npm install` again rather than hand-merging.

**Files Team Two owns (please do not rewrite; ask or open a PR to us):** `lib/discovery/`, `lib/billing/`, `lib/cost/`, `lib/seo/`, `lib/theme-rollback.ts`, `lib/admin-login-guard.ts`, `lib/admin-sign-in.ts`, `app/robots.ts`, `app/sitemap.ts`, `docs/team-two/`, `tools/team-two-qa/`, `tests/fixtures/theme-acceptance/`.

**Files Team Two edited once, now yours again:** the theme components and CSS modules touched by #189, `app/admin/discovery/page.tsx` (one "Ranked view" link), the admin navigation (one entry), `app/layout.tsx`, `app/product/[id]/page.tsx`, `app/api/admin/session/route.ts`, `lib/admin-auth.ts`.

**Files Team Two will NOT touch while your branches are open:** `lib/owner-store-summary-rpc.ts`, `lib/merchant-first-product-db.ts`, `lib/merchant-preview-content-db.ts`, anything under `infra/`, `database/` or `.github/` (apart from the one line already added). Your open branches `codex/merchant-multiple-product-drafts` and `codex/merchant-storefront-categories-and-content` edit the first two.

**Ground rules:** one `team2/*` branch per task; pull request into `zayvi-admin-dashboard`; no direct pushes to your `codex/*` branches; every Team Two change carries tests and a note in `docs/team-two/`.

## 3. What Team One needs to do

Highest priority first. Items marked (A) need AWS, an account or a database change, which Team Two will not do.

1. **Merge the latest `zayvi-admin-dashboard` into your open branches** (section 2) and redeploy the Preview to pick up Next.js 16.5.0. (A for the redeploy)
2. **Decide the release path to `main`.** The branch is about 400 commits ahead. Staged releases are safer than one merge.
3. **Billing hooks (A).** Add the checks inside the Lambdas (`infra/lambda/theme-drafts.js`, `theme-releases.js`, `storefront-markets.js`), where the business and its data are known. Copy-paste snippets are in `docs/team-two/billing-hooks.md`. Also the add-product and content-publish hooks once your two open branches merge. Roll out in order: `off`, then `shadow` in Preview, then `enforce` only after the subscription store and provider webhook exist.
4. **Subscription store and provider webhook (A).** Apply the proposed schema in `docs/team-two/billing.md` (migration plus AWS packaging) and add the real signature check and `app/api/billing/webhooks/[provider]/route.ts`.
5. **Rollback (A).** Add the schema change in `docs/team-two/rollback.md` and connect the planner. Until then, premium themes are only blocked in the browser, not on the server.
6. **Account recovery (A).** Cognito and AWS configuration.
7. **Restore drill and separate production release (A).** Evidence is still missing.
8. **Vercel firewall rate limits (A):** `/api/admin/session` first, then the public storefront endpoints (cart price, delivery, products). The in-code admin lockout is per server copy, so this is the real control.
9. **Preview database memory alarm (A).** Decide whether to give it more memory, and tell the owner the monthly cost. The cost model in `lib/cost/` needs these real prices.
10. **Merchant menu links.** Nothing stores published menu links yet, so themes cannot show them. Decide where merchants set them.
11. **Collection pages.** None exist yet, so the sitemap lists none. Add them, then add them to the sitemap.
12. **Content-Security-Policy.** Needs a nonce plan and a report endpoint. Team Two can draft it when you are ready.
13. **Two tests not in CI:** `tests/preview-notification-scope.test.cjs` and `tests/theme-colours.test.mjs`. The second imports a `.ts` file directly, so it needs bundling first.
14. **Lint.** Several hundred existing lint problems in files Team Two did not touch (324 when last counted); lint is not part of CI.
15. **Default Store faint labels.** `AGENTS.md` says the baseline must not change without the owner's explicit request. Two labels sit at about 4.2:1 contrast. Only change them if the owner says so.
16. **Muse theme.** Keep the shopper note, or remove the numbered markers from real stores.
17. **Refund route conflict (#182 vs #185).** Both rewrite the Kredal test refund route and Lambda. Merge one first, rebase the other, and keep the stricter rules (no browser-set amount; refuse a return that already has a refund reference).
18. **Refund cap.** Before real money moves, check on our side that total refunds never exceed the amount paid; today only Kredal enforces it.

## 4. What Team Two will do next

- Review every Team One pull request for loopholes (payments, tenant isolation, redirects, error leaks) before it is merged, on request.
- Finish the security review: only the main payment and login paths have been read so far, not all 85 API routes.
- Connect discovery to real data once the owner chooses sources and supplies credentials; add demand and cost inputs so products can get an overall score.
- Fill the cost model with real prices once Team One and the owner supply them.
- Re-run the accessibility script after Team One changes and report regressions.
- Draft the Content-Security-Policy and the collection-page SEO when those pages exist.
- Anything on this list that Team One would rather hand over: say so in a pull request and Team Two will take it.

## 5. Decisions only the owner can make

Plan prices, trial and grace lengths and what happens when a paid plan ends; refund and tax rules (an accountant should confirm UK and Nigeria VAT); which real data sources discovery uses and who supplies credentials; which payment provider handles subscriptions in each market; the Default Store label change; whether to set `ZAYVI_ADMIN_SESSION_EPOCH`; and the release path to `main`.
