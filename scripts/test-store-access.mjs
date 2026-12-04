import {build} from 'esbuild';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
const temporary=await mkdtemp(join(process.cwd(),'.zayvi-access-tests-'));
try {
  await build({banner:{js:"import {createRequire} from 'node:module';const require=createRequire(import.meta.url);"},entryPoints:[
    'tests/merchant-migrations.test.ts','tests/merchant-lambda-transport.test.ts','tests/merchant-preview-connection.test.ts','tests/kredal-webhook-retry.test.ts','tests/merchant-registration-postgres.test.ts','tests/owner-remote-runtime.test.ts','tests/owner-store-summary-rpc.test.ts','tests/owner-session-lifecycle-rpc.test.ts','tests/owner-rate-limit.test.ts','tests/order-search-handoff.test.ts','tests/customer-workspace.test.ts','tests/order-filter-navigation.test.ts','tests/hammy-saved-basket.test.ts','tests/commerce-analytics.test.ts','tests/security-domain.test.ts','tests/store-access.test.ts','tests/store-database.test.ts',
    'tests/owner-session-completion-rpc.test.ts','tests/owner-attempt-rpc.test.ts','tests/owner-identity.test.ts','tests/owner-auth-runtime.test.ts','tests/owner-login-context.test.ts','tests/owner-auth-http.test.ts','tests/owner-sessions-postgres.test.ts','tests/owner-login-identity.test.ts','tests/owner-login-completion.test.ts','tests/owner-login.test.ts','tests/owner-login-postgres.test.ts','tests/tenant-membership-directory.test.ts','tests/tenant-membership-postgres.test.ts',
    'tests/preview-buyer-draft.test.ts','tests/square-sandbox-ledger.test.ts','tests/security-headers.test.ts','tests/billing-entitlements.test.ts','tests/billing-lifecycle.test.ts','tests/billing-webhooks.test.ts','tests/discovery-import-dedupe.test.ts','tests/discovery-forecast.test.ts','tests/discovery-scoring-review.test.ts','tests/seo-product.test.ts','tests/seo-sitemap.test.ts','tests/cost-model.test.ts','tests/cost-payment-fees.test.ts','tests/theme-rollback.test.ts',
    'tests/admin-connections.test.ts','tests/design-history.test.ts','tests/order-work-queue.test.ts','tests/schema-readiness-gate.test.ts','tests/store-setup.test.ts','tests/storefront-theme-directions.test.ts','tests/theme-catalogue.test.ts','tests/theme-draft-session.test.ts','tests/theme-drafts.test.ts','tests/theme-merchant-content.test.ts','tests/theme-preview-engine.test.ts','tests/theme-registry.test.ts','tests/theme-release-review.test.ts','tests/theme-release.test.ts','tests/theme-studio-initial.test.ts','tests/ci-test-coverage.test.ts','tests/admin-login-hardening.test.ts','tests/a11y-contrast.test.ts','tests/billing-hooks.test.ts','tests/discovery-admin-hooks.test.ts','tests/api-route-auth-coverage.test.ts','tests/csp-builder.test.ts','tests/seo-collection.test.ts','tests/admin-billing-overview.test.ts','tests/cost-profit-calculator.test.ts','tests/forecast-trends.test.ts','tests/admin-nav-preference.test.ts',
  ],bundle:true,platform:'node',format:'esm',packages:'external',outdir:temporary,outExtension:{'.js':'.mjs'},logLevel:'warning'});
  const files=(await readdir(temporary)).filter(file=>file.endsWith('.mjs')).map(file=>join(temporary,file));
  const result=spawnSync(process.execPath,['--test',...files],{stdio:'inherit'});
  if(result.error)throw result.error;
  process.exitCode=result.status??1;
} finally {await rm(temporary,{recursive:true,force:true});}
