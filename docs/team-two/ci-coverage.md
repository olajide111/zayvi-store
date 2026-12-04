# CI test coverage

## What was wrong
CI (the workflow `.github/workflows/domain-security-tests.yml`) runs two scripts, `npm run test:store-access` and `npm run test:storefront`. Each script runs only the test files typed into its list. Nineteen test files in `tests/` were on neither list, so they never ran in CI, including the theme draft, theme release and theme registry tests. (The other workflow, `app-validation.yml`, only does typecheck, Lambda syntax check, build and migration packaging; it runs no tests.)

## What now runs
Fifteen `.test.ts` files were added to `scripts/test-store-access.mjs`:
admin-connections, design-history, order-work-queue, schema-readiness-gate, store-setup, storefront-theme-directions, theme-catalogue, theme-draft-session, theme-drafts, theme-merchant-content, theme-preview-engine, theme-registry, theme-release-review, theme-release, theme-studio-initial.

Four `.test.tsx` files were added to `scripts/test-storefront.mjs`:
hammy-photo-workspace, original-theme, product-gallery, store-dashboard-tabs.

Test counts: store-access 284 before, 343 after (58 from the 15 files, 1 new guard). Storefront 380 before, 395 after (15 from the 4 files). All pass.

## Two tests needed fixing (stale, not product bugs)
- `theme-registry.test.ts`, "Camden campaign ... unchanged": compares the Camden storefront with a frozen commit. Camden's text and palette are unchanged, but a plain "+" and an arrow character were deliberately swapped for icons. The test now treats those two swaps as equal; everything else is still compared exactly.
- `storefront-theme-directions.test.ts`, "no name or path clashes": it demanded that only a short list of files changed since a frozen commit; 632 files have changed since, so it could never pass. That allow-list check was removed (commented in the test). The check that the isolated folders did not exist at the frozen commit is kept.

Both tests read old git commits, and CI normally downloads only the latest commit. So the workflow checkout now uses `fetch-depth: 0` (full history), and both tests skip with a message if the old commit is missing, instead of failing.

## The guard so this cannot happen again
`tests/ci-test-coverage.test.ts` (registered in the store-access script) fails if any `tests/*.test.ts` or `*.test.tsx` file is neither listed in a script nor in its `EXCLUDED` list (each entry needs a reason). It also fails if a script lists a file that does not exist.

## Excluded on purpose
Nothing needed excluding; no test needs a live database or network. The `EXCLUDED` list is empty and ready for use.

## Not covered by the guard (for Team One to decide)
Two tests of other file types are also never run by CI. Both pass when run by hand: `tests/preview-notification-scope.test.cjs` (2 tests, checks the Terraform preview review script) and `tests/theme-colours.test.mjs` (4 tests; it imports a `.ts` file directly, which relies on Node's built-in TypeScript support, so it should be bundled like the others before being registered). They need a small runner line or conversion.
