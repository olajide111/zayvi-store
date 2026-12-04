import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BILLING_DENIAL_HTTP_STATUS, BILLING_DENIAL_MESSAGES, billingEnforcementMode, canEnableMarkets, canPublish, canSaveThemeDraft,
  notConfiguredSubscriptionLoader, resetBillingGateWarningsForTests, runBillingGate, tenantLogLabel, transitionSubscription,
  type BillingGateLogEntry, type BillingSubject, type Subscription, type SubscriptionLoader,
} from '../lib/billing';
import {ALL_STUDIO_THEMES} from '../lib/theme-registry';
import {at, ctx, subscription, tiers} from './billing-fixtures';

const TENANT = '7d3f1c2a-0b4e-4f6a-9c1d-2e3f4a5b6c7d';
const premium = ALL_STUDIO_THEMES.find(t => t.premium)!.id;
const standard = 'original';
const now = () => at(1);

function loaderOf(sub: Subscription | null, calls: string[] = []): SubscriptionLoader {
  return async (tenantId) => { calls.push(tenantId); return sub; };
}

function logs() {
  const lines: BillingGateLogEntry[] = [];
  return {lines, onShadow: (entry: BillingGateLogEntry) => { lines.push(entry); }};
}

const draftCheck = (themeId: string) => ({checkName: 'canSaveThemeDraft', check: (s: BillingSubject) => canSaveThemeDraft(s, {tenantId: TENANT, themeId}, tiers)});

test('mode reads ZAYVI_BILLING_ENFORCEMENT and defaults to off', () => {
  assert.equal(billingEnforcementMode({}), 'off');
  assert.equal(billingEnforcementMode({ZAYVI_BILLING_ENFORCEMENT: ''}), 'off');
  assert.equal(billingEnforcementMode({ZAYVI_BILLING_ENFORCEMENT: 'on'}), 'off');
  assert.equal(billingEnforcementMode({ZAYVI_BILLING_ENFORCEMENT: 'true'}), 'off');
  assert.equal(billingEnforcementMode({ZAYVI_BILLING_ENFORCEMENT: 'shadow'}), 'shadow');
  assert.equal(billingEnforcementMode({ZAYVI_BILLING_ENFORCEMENT: ' Enforce '}), 'enforce');
});

test('off mode never loads a subscription, never runs the check, never logs and never blocks', async () => {
  const calls: string[] = [];
  const {lines, onShadow} = logs();
  let checked = 0;
  for (const mode of ['off', undefined] as const) {
    const result = await runBillingGate({
      mode, tenantId: TENANT, checkName: 'canPublish', onShadow, now,
      subjectLoader: loaderOf(null, calls),
      check: () => { checked += 1; return {allowed: false, code: 'MISSING_SUBSCRIPTION', message: 'x'}; },
    });
    assert.deepEqual(result, {allowed: true, mode: 'off', applied: 'off', decision: null});
  }
  assert.deepEqual(calls, []);
  assert.equal(checked, 0);
  assert.deepEqual(lines, []);
});

test('shadow never blocks, and logs one line per would-be denial', async () => {
  const {lines, onShadow} = logs();
  const calls: string[] = [];
  const denied = await runBillingGate({mode: 'shadow', tenantId: TENANT, ...draftCheck(premium), subjectLoader: loaderOf(subscription({tenantId: TENANT, planId: 'free'}), calls), onShadow, now});
  assert.equal(denied.allowed, true);
  assert.equal(denied.applied, 'shadow');
  assert.deepEqual(calls, [TENANT]);
  assert.equal(lines.length, 1);
  assert.deepEqual(lines[0], {
    event: 'billing_gate_would_deny', mode: 'shadow', applied: 'shadow', check: 'canSaveThemeDraft',
    code: 'PREMIUM_THEME_NOT_IN_PLAN', tenant: tenantLogLabel(TENANT), subscriptionStore: 'configured',
  });

  const fine = await runBillingGate({mode: 'shadow', tenantId: TENANT, ...draftCheck(premium), subjectLoader: loaderOf(subscription({tenantId: TENANT, planId: 'growth'})), onShadow, now});
  assert.equal(fine.allowed, true);
  assert.equal(lines.length, 1, 'allowed decisions are not logged');
});

test('enforce with the default "not configured" loader behaves as shadow and warns once', async () => {
  resetBillingGateWarningsForTests();
  const {lines, onShadow} = logs();
  for (const subjectLoader of [undefined, notConfiguredSubscriptionLoader, async () => ({status: 'not-configured' as const})]) {
    const result = await runBillingGate({mode: 'enforce', tenantId: TENANT, ...draftCheck(standard), subjectLoader, onShadow, now});
    assert.equal(result.allowed, true);
    assert.equal(result.applied, 'shadow');
  }
  const warnings = lines.filter(l => l.event === 'billing_gate_store_not_configured');
  assert.equal(warnings.length, 1);
  const shadowed = lines.filter(l => l.event === 'billing_gate_would_deny');
  assert.equal(shadowed.length, 3);
  assert.ok(shadowed.every(l => l.code === 'MISSING_SUBSCRIPTION' && l.subscriptionStore === 'not-configured'));
});

test('enforce with a configured loader blocks with stable codes and 402/403', async () => {
  const lapsedResult = transitionSubscription(subscription({tenantId: TENANT}), {to: 'expired'}, ctx('lapse', at(0)));
  assert.ok(lapsedResult.ok);
  const cases: Array<[string, Subscription | null, ReturnType<typeof draftCheck>, string, number]> = [
    ['no subscription', null, draftCheck(standard), 'MISSING_SUBSCRIPTION', 402],
    ['lapsed plan', lapsedResult.subscription, draftCheck(standard), 'SUBSCRIPTION_EXPIRED', 402],
    ['premium theme on free plan', subscription({tenantId: TENANT, planId: 'free'}), draftCheck(premium), 'PREMIUM_THEME_NOT_IN_PLAN', 402],
    ['subscription of another tenant', subscription({tenantId: 'other-tenant'}), draftCheck(standard), 'TENANT_MISMATCH', 403],
    ['draft for another tenant', subscription({tenantId: TENANT}), {checkName: 'canSaveThemeDraft', check: s => canSaveThemeDraft(s, {tenantId: 'other-tenant', themeId: standard}, tiers)}, 'TENANT_MISMATCH', 403],
  ];
  for (const [label, sub, check, code, status] of cases) {
    const {lines, onShadow} = logs();
    const result = await runBillingGate({mode: 'enforce', tenantId: TENANT, ...check, subjectLoader: loaderOf(sub), onShadow, now});
    assert.equal(result.allowed, false, label);
    if (result.allowed) continue;
    assert.equal(result.status, status, label);
    assert.deepEqual(result.body, {error: BILLING_DENIAL_MESSAGES[code as keyof typeof BILLING_DENIAL_MESSAGES], code, message: BILLING_DENIAL_MESSAGES[code as keyof typeof BILLING_DENIAL_MESSAGES]}, label);
    assert.deepEqual(lines, [], `${label}: enforce does not log`);
  }

  const ok = await runBillingGate({mode: 'enforce', tenantId: TENANT, ...draftCheck(premium), subjectLoader: loaderOf(subscription({tenantId: TENANT, planId: 'growth'})), now});
  assert.equal(ok.allowed, true);
  assert.equal(ok.applied, 'enforce');
});

test('enforce fails closed when the configured loader errors; shadow does not block', async () => {
  const broken: SubscriptionLoader = async () => { throw new Error('db down: password=hunter2'); };
  const {lines, onShadow} = logs();
  const enforced = await runBillingGate({mode: 'enforce', tenantId: TENANT, ...draftCheck(standard), subjectLoader: broken, onShadow, now});
  assert.equal(enforced.allowed, false);
  if (!enforced.allowed) { assert.equal(enforced.status, 503); assert.equal(enforced.body.code, 'BILLING_UNAVAILABLE'); }
  const shadow = await runBillingGate({mode: 'shadow', tenantId: TENANT, ...draftCheck(standard), subjectLoader: broken, onShadow, now});
  assert.equal(shadow.allowed, true);
  assert.equal(lines.length, 1);
  assert.ok(!JSON.stringify(lines).includes('hunter2'));
});

test('every denial code has an HTTP status', () => {
  for (const code of Object.keys(BILLING_DENIAL_MESSAGES)) {
    assert.ok([402, 403].includes(BILLING_DENIAL_HTTP_STATUS[code as keyof typeof BILLING_DENIAL_HTTP_STATUS]), code);
  }
});

test('the default log line is one console.warn line with no full tenant id or secrets', async () => {
  const original = console.warn;
  const printed: string[] = [];
  console.warn = (...args: unknown[]) => { printed.push(args.map(String).join(' ')); };
  try {
    await runBillingGate({mode: 'shadow', tenantId: TENANT, ...draftCheck(premium), subjectLoader: loaderOf(subscription({tenantId: TENANT, planId: 'free'})), now});
  } finally {
    console.warn = original;
  }
  assert.equal(printed.length, 1);
  const line = printed[0];
  assert.match(line, /^\[zayvi-billing\] \{.*\}$/);
  assert.ok(!line.includes(TENANT));
  assert.ok(!line.includes(TENANT.slice(0, 8)));
  assert.ok(!line.includes('ps_'), 'no provider reference');
  assert.ok(!line.includes('sub-'), 'no subscription id');
  assert.ok(!line.includes('membership-1'), 'no actor id');
  assert.ok(line.includes(tenantLogLabel(TENANT)));
  assert.match(tenantLogLabel(TENANT), /^t_[0-9a-f]{8}$/);
  assert.equal(tenantLogLabel(''), 'none');
});

test('the checks Team One will hook behave as documented', async () => {
  const free = subscription({tenantId: TENANT, planId: 'free'});
  const growth = subscription({tenantId: TENANT, planId: 'growth'});
  const run = (sub: Subscription, checkName: string, check: (s: BillingSubject) => ReturnType<typeof canPublish>) =>
    runBillingGate({mode: 'enforce', tenantId: TENANT, checkName, check, subjectLoader: loaderOf(sub), now});

  // Publish and rollback to a premium version are both publishes.
  const publishPremium = (s: BillingSubject) => canPublish(s, {tenantId: TENANT, themeId: premium, markets: ['GB'], productCount: 3}, tiers);
  const denied = await run(free, 'canPublish', publishPremium);
  assert.equal(denied.allowed, false);
  if (!denied.allowed) assert.equal(denied.body.code, 'PREMIUM_THEME_NOT_IN_PLAN');
  assert.equal((await run(growth, 'canPublish', publishPremium)).allowed, true);

  // Markets: only newly enabled markets are checked; switching off is always allowed.
  const enable = (requested: string[], current: string[]) => (s: BillingSubject) => canEnableMarkets(s, requested, current);
  const second = await run(free, 'canEnableMarket', enable(['GB', 'NG'], ['GB']));
  assert.equal(second.allowed, false);
  if (!second.allowed) { assert.equal(second.body.code, 'MARKET_LIMIT_REACHED'); assert.equal(second.status, 402); }
  assert.equal((await run(free, 'canEnableMarket', enable(['NG'], ['GB']))).allowed, true, 'swap one market for another');
  assert.equal((await run(free, 'canEnableMarket', enable(['GB'], ['GB', 'NG']))).allowed, true, 'turning one off');
  assert.equal((await run(growth, 'canEnableMarket', enable(['GB', 'NG'], ['GB']))).allowed, true);
  const unsupported = await run(growth, 'canEnableMarket', enable(['GB', 'US'], ['GB']));
  assert.equal(unsupported.allowed, false);
  if (!unsupported.allowed) assert.equal(unsupported.status, 403);
});
