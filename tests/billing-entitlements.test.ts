import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BILLING_DENIAL_MESSAGES, buildFreeReplacementDraft, canAddProduct, canAddTeamSeat, canEnableMarket, canPublish,
  canRender, canSaveThemeDraft, canUseCustomDomain, canUseTheme, catalogueHasUndecidedPrices, OWNER_DECISION,
  planStoreAfterEntitlementChange, resolveEntitlements, transitionSubscription, validatePlanCatalogue,
  type PlanCatalogue,
} from '../lib/billing';
import {ALL_STUDIO_THEMES} from '../lib/theme-registry';
import {at, catalogue, ctx, policy, subject, subscription, tiers} from './billing-fixtures';

const premium = ALL_STUDIO_THEMES.find(t => t.premium)!.id;
const standard = 'original';
const reviewOnly = ALL_STUDIO_THEMES.find(t => t.reviewOnly)!.id;

test('placeholder catalogue is valid data with undecided paid prices in GBP and NGN', () => {
  assert.deepEqual(validatePlanCatalogue(catalogue), []);
  assert.equal(catalogueHasUndecidedPrices(catalogue), true);
  for (const plan of catalogue.plans) {
    assert.equal(plan.prices.GB.currency, 'GBP');
    assert.equal(plan.prices.NG.currency, 'NGN');
    if (plan.id !== 'free') {
      assert.equal(plan.prices.GB.monthlyMinorUnits, null);
      assert.equal(plan.prices.GB.status, OWNER_DECISION);
    }
  }
  const broken: PlanCatalogue = {...catalogue, fallbackPlanId: 'growth'};
  assert.ok(validatePlanCatalogue(broken).some(e => e.includes('fallback plan must not include premium')));
});

test('deny by default: missing subscription, unknown plan, missing tenant context, bad clock', () => {
  for (const check of [
    canUseTheme(subject(null), standard, tiers),
    canAddProduct(subject(null), 0),
    canEnableMarket(subject(null), 'GB', []),
    canUseCustomDomain(subject(undefined as never)),
  ]) assert.deepEqual(check, {allowed: false, code: 'MISSING_SUBSCRIPTION', message: BILLING_DENIAL_MESSAGES.MISSING_SUBSCRIPTION});

  const unknown = {...subscription(), planId: 'platinum'};
  assert.equal((canAddProduct(subject(unknown), 0) as {code: string}).code, 'UNKNOWN_PLAN');
  assert.equal((canAddProduct({...subject(subscription()), tenantId: ''}, 0) as {code: string}).code, 'MISSING_TENANT_CONTEXT');
  assert.equal((canAddProduct({...subject(subscription()), now: 'yesterday'}, 0) as {code: string}).code, 'INVALID_CLOCK');
  assert.equal(canRender(subject(null), {tenantId: 'tenant-a', themeId: standard, publishedAt: at(0)}, tiers).mode, 'unavailable');
});

test('cross-tenant checks always fail', () => {
  const tenantB = subscription({tenantId: 'tenant-b', planId: 'pro'});
  // Tenant A request presenting tenant B's subscription.
  assert.equal((canUseTheme(subject(tenantB), premium, tiers) as {code: string}).code, 'TENANT_MISMATCH');
  assert.equal((canAddProduct(subject(tenantB), 0) as {code: string}).code, 'TENANT_MISMATCH');
  // Tenant A's own subscription but a draft / release owned by tenant B.
  const own = subject(subscription({planId: 'pro'}));
  assert.equal((canSaveThemeDraft(own, {tenantId: 'tenant-b', themeId: standard}, tiers) as {code: string}).code, 'TENANT_MISMATCH');
  assert.equal((canPublish(own, {tenantId: 'tenant-b', themeId: standard, markets: ['GB'], productCount: 1}, tiers) as {code: string}).code, 'TENANT_MISMATCH');
  const render = canRender(own, {tenantId: 'tenant-b', themeId: standard, publishedAt: at(0)}, tiers);
  assert.equal(render.mode, 'unavailable');
  assert.equal((render as {code: string}).code, 'TENANT_MISMATCH');
});

test('themes: premium needs a premium plan, review-only designs and unknown ids are never usable', () => {
  const free = subject(subscription({planId: 'free', periodEndDays: null}));
  const growth = subject(subscription({planId: 'growth'}));
  assert.equal(canUseTheme(free, standard, tiers).allowed, true);
  assert.equal((canUseTheme(free, premium, tiers) as {code: string}).code, 'PREMIUM_THEME_NOT_IN_PLAN');
  assert.equal(canUseTheme(growth, premium, tiers).allowed, true);
  assert.equal((canUseTheme(growth, reviewOnly, tiers) as {code: string}).code, 'THEME_REVIEW_ONLY');
  assert.equal((canUseTheme(growth, 'not-a-theme', tiers) as {code: string}).code, 'UNKNOWN_THEME');
});

test('plan limits: products, markets, custom domain and team seats', () => {
  const free = subject(subscription({planId: 'free', periodEndDays: null}));
  const freeMax = catalogue.plans.find(p => p.id === 'free')!.entitlements.maxProducts!;
  assert.equal(canAddProduct(free, freeMax - 1).allowed, true);
  assert.equal((canAddProduct(free, freeMax) as {code: string}).code, 'PRODUCT_LIMIT_REACHED');
  assert.equal(canEnableMarket(free, 'NG', []).allowed, true);
  assert.equal(canEnableMarket(free, 'GB', ['GB']).allowed, true);
  assert.equal((canEnableMarket(free, 'NG', ['GB']) as {code: string}).code, 'MARKET_LIMIT_REACHED');
  assert.equal((canEnableMarket(free, 'US', []) as {code: string}).code, 'UNSUPPORTED_MARKET');
  assert.equal((canUseCustomDomain(free) as {code: string}).code, 'CUSTOM_DOMAIN_NOT_IN_PLAN');
  assert.equal((canAddTeamSeat(free, 1) as {code: string}).code, 'TEAM_SEAT_LIMIT_REACHED');
  const pro = subject(subscription({planId: 'pro'}));
  assert.equal(canAddProduct(pro, 1_000_000).allowed, true);
  assert.equal(canPublish(pro, {tenantId: 'tenant-a', themeId: premium, markets: ['GB', 'NG'], productCount: 900}, tiers).allowed, true);
  assert.equal((canPublish(free, {tenantId: 'tenant-a', themeId: standard, markets: ['GB', 'NG'], productCount: 1}, tiers) as {code: string}).code, 'MARKET_LIMIT_REACHED');
  assert.equal((canPublish(free, {tenantId: 'tenant-a', themeId: standard, markets: [], productCount: 1}, tiers) as {code: string}).code, 'NO_MARKET_SELECTED');
  assert.equal((canPublish(free, {tenantId: 'tenant-a', themeId: standard, markets: ['GB'], productCount: freeMax + 1}, tiers) as {code: string}).code, 'PRODUCT_LIMIT_REACHED');
});

test('downgrade keeps the live premium store for the grace period, blocks new premium publishes, never deletes', () => {
  const growth = subscription({planId: 'growth'});
  const release = {tenantId: 'tenant-a', themeId: premium, publishedAt: at(1)};
  assert.equal(canRender(subject(growth, at(2)), release, tiers).mode, 'published');

  const downgraded = transitionSubscription(growth, {to: 'active', planId: 'free', currentPeriodEnd: null}, ctx('downgrade-1', at(3), 'Seller moved to Free.'));
  assert.ok(downgraded.ok && downgraded.changed);
  const sub = downgraded.subscription;
  assert.equal(sub.renderGrace?.startedAt, at(3));
  assert.equal(sub.renderGrace?.endsAt, at(3 + policy.storeGraceDays));

  // During grace: still live, but no new premium draft or publish.
  const during = subject(sub, at(4));
  const render = canRender(during, release, tiers);
  assert.equal(render.mode, 'published-in-grace');
  assert.equal((canSaveThemeDraft(during, {tenantId: 'tenant-a', themeId: premium}, tiers) as {code: string}).code, 'PREMIUM_THEME_NOT_IN_PLAN');
  assert.equal((canPublish(during, {tenantId: 'tenant-a', themeId: premium, markets: ['GB'], productCount: 1}, tiers) as {code: string}).code, 'PREMIUM_THEME_NOT_IN_PLAN');
  assert.equal(canPublish(during, {tenantId: 'tenant-a', themeId: standard, markets: ['GB'], productCount: 1}, tiers).allowed, true);
  const keep = planStoreAfterEntitlementChange(during, release, tiers);
  assert.equal(keep.action, 'keep-live');
  assert.match((keep as {notice: string}).notice, /Nothing has been deleted/);

  // A premium release published AFTER the downgrade gets no grace.
  assert.equal(canRender(during, {...release, publishedAt: at(3.5)}, tiers).mode, 'free-fallback');

  // After grace: free-theme fallback render plus a replacement draft for review.
  const after = subject(sub, at(3 + policy.storeGraceDays + 1));
  const fallback = canRender(after, release, tiers);
  assert.equal(fallback.mode, 'free-fallback');
  const plan = planStoreAfterEntitlementChange(after, release, tiers);
  assert.equal(plan.action, 'prepare-free-draft');

  const source = Object.freeze({kind: 'studio-draft' as const, themeId: premium, draft: Object.freeze({brand: 'Ade Studio', headline: 'Made in Lagos', font: 'serif', palette: 'custom', motion: 'subtle', colours: Object.freeze({canvas: '#ffffff', ink: '#111111', accent: '#884422'})})});
  const replacement = buildFreeReplacementDraft(source, policy.fallbackFreeThemeId, tiers);
  assert.ok(replacement.ok);
  assert.equal(replacement.themeId, policy.fallbackFreeThemeId);
  assert.equal(replacement.requiresMerchantReview, true);
  assert.equal(replacement.draft.brand, 'Ade Studio');
  assert.equal(replacement.draft.headline, 'Made in Lagos');
  assert.equal(source.themeId, premium, 'source design is untouched');
  assert.equal((buildFreeReplacementDraft(source, premium, tiers) as {ok: boolean}).ok, false);

  // Upgrading again clears the grace and the original premium release renders normally.
  const back = transitionSubscription(sub, {to: 'active', planId: 'growth', currentPeriodEnd: at(60)}, ctx('upgrade-1', at(30)));
  assert.ok(back.ok);
  assert.equal(back.subscription.renderGrace, null);
  assert.equal(canRender(subject(back.subscription, at(31)), release, tiers).mode, 'published');
});

test('payment grace restricts to fallback allowances and keeps the store live, then pauses it', () => {
  const growth = subscription({planId: 'growth', periodEndDays: 30});
  const release = {tenantId: 'tenant-a', themeId: premium, publishedAt: at(1)};
  // Period end passes with no renewal: past_due (full access) ...
  const pastDue = subject(growth, at(31));
  const r1 = resolveEntitlements(pastDue);
  assert.ok(r1.allowed && r1.snapshot.access === 'full' && r1.snapshot.subscription.status === 'past_due');
  // ... then grace: restricted, premium blocked with a specific code, store still live.
  const graceDay = 30 + policy.pastDueDaysBeforeGrace + 1;
  const inGrace = subject(growth, at(graceDay));
  const r2 = resolveEntitlements(inGrace);
  assert.ok(r2.allowed && r2.snapshot.access === 'restricted');
  assert.equal((canUseTheme(inGrace, premium, tiers) as {code: string}).code, 'PREMIUM_BLOCKED_DURING_GRACE');
  assert.equal(canRender(inGrace, release, tiers).mode, 'published-in-grace');
  // ... then expired and past store grace: paused, never deleted.
  const late = subject(growth, at(120));
  assert.equal((canAddProduct(late, 0) as {code: string}).code, 'SUBSCRIPTION_EXPIRED');
  const paused = planStoreAfterEntitlementChange(late, release, tiers);
  assert.equal(paused.action, 'pause-storefront');
  assert.match((paused as {notice: string}).notice, /nothing has been deleted/);
});
