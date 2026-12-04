import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAppendOnlyAuditExtension, processBillingWebhook,
  type BillingEventParser, type ProviderBillingEvent, type WebhookDependencies,
} from '../lib/billing';
import {fixedTokenVerifier, InMemoryBillingEventLedger, InMemorySubscriptionRepository} from '../lib/billing/in-memory-ports';
import {at, catalogue, policy, subscription} from './billing-fixtures';

const parser: BillingEventParser = {parse(raw) {
  try { return JSON.parse(raw) as ProviderBillingEvent; } catch { return null; }
}};

function setup(now = at(10)) {
  const ledger = new InMemoryBillingEventLedger();
  const subscriptions = new InMemorySubscriptionRepository([
    subscription({tenantId: 'tenant-a', status: 'trialing', planId: 'growth', periodEndDays: null, ref: 'ps_a'}),
    subscription({tenantId: 'tenant-b', status: 'active', planId: 'pro', ref: 'ps_b'}),
  ]);
  let clock = now;
  const deps: WebhookDependencies = {
    provider: 'testpay', verifier: fixedTokenVerifier('x-test-signature', 'valid'), parser, ledger, subscriptions,
    catalogue, policy, now: () => clock,
  };
  return {deps, ledger, subscriptions, setNow: (value: string) => { clock = value; }};
}

function event(overrides: Partial<ProviderBillingEvent>): ProviderBillingEvent {
  return {
    provider: 'testpay', eventId: 'evt_1', occurredAt: at(9), sequence: null, providerSubscriptionRef: 'ps_a',
    status: 'active', planId: 'growth', currentPeriodEnd: at(40), trialEndsAt: null, claimedTenantId: null, ...overrides,
  };
}

const send = (deps: WebhookDependencies, e: ProviderBillingEvent | string, signature = 'valid') =>
  processBillingWebhook({rawBody: typeof e === 'string' ? e : JSON.stringify(e), headers: {'x-test-signature': signature}}, deps);

test('signature is verified before anything is read or stored', async () => {
  const {deps, ledger} = setup();
  const result = await send(deps, event({}), 'forged');
  assert.equal(result.code, 'INVALID_SIGNATURE');
  assert.equal(result.httpStatus, 401);
  assert.equal(ledger.all().length, 0);
  const malformed = await send(deps, '{"not":"an event"}');
  assert.equal(malformed.code, 'MALFORMED_EVENT');
  assert.equal(malformed.httpStatus, 400);
});

test('applies an event once; replaying it is a safe duplicate', async () => {
  const {deps, subscriptions, ledger} = setup();
  const first = await send(deps, event({}));
  assert.equal(first.status, 'applied');
  const after = subscriptions.get('sub-tenant-a')!;
  assert.equal(after.status, 'active');
  assert.equal(after.audit.at(-1)!.actor.type, 'provider');
  assert.equal(after.audit.at(-1)!.idempotencyKey, 'testpay:evt_1');

  for (let i = 0; i < 3; i += 1) {
    const replay = await send(deps, event({}));
    assert.equal(replay.status, 'duplicate');
    assert.equal(replay.httpStatus, 200);
  }
  assert.equal(subscriptions.get('sub-tenant-a'), after, 'replays do not touch the subscription');
  // Even if the ledger is lost, the subscription's own record blocks a second application.
  ledger.clear();
  const afterLedgerLoss = await send(deps, event({}));
  assert.equal(afterLedgerLoss.status, 'duplicate');
  assert.equal(subscriptions.get('sub-tenant-a')!.audit.length, after.audit.length);
});

test('out-of-order events converge to the newest state in every arrival order', async () => {
  const events = [
    event({eventId: 'evt_trial', occurredAt: at(2), status: 'trialing', trialEndsAt: at(14), currentPeriodEnd: null}),
    event({eventId: 'evt_active', occurredAt: at(2.5), status: 'active', planId: 'growth', currentPeriodEnd: at(32)}),
    event({eventId: 'evt_failed', occurredAt: at(3), status: 'past_due', planId: 'growth', currentPeriodEnd: at(32)}),
    event({eventId: 'evt_recovered', occurredAt: at(4), status: 'active', planId: 'pro', currentPeriodEnd: at(34)}),
  ];
  const permutations = (items: ProviderBillingEvent[]): ProviderBillingEvent[][] =>
    items.length <= 1 ? [items] : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map(rest => [item, ...rest]));
  const finals = new Set<string>();
  for (const order of permutations(events)) {
    const {deps, subscriptions} = setup(at(4.5)); // all events are inside the stale window
    const outcomes = [];
    for (const e of order) outcomes.push(await send(deps, e));
    const final = subscriptions.get('sub-tenant-a')!;
    finals.add(`${final.status}/${final.planId}/${final.currentPeriodEnd}/${final.lastProviderEvent?.eventId}`);
    assert.ok(outcomes.every(o => o.httpStatus === 200));
    if (order[0].eventId === 'evt_recovered') assert.ok(outcomes.slice(1).every(o => o.code === 'OUT_OF_ORDER'));
  }
  assert.deepEqual([...finals], [`active/pro/${at(34)}/evt_recovered`]);
});

test('provider sequence numbers take priority over timestamps', async () => {
  const {deps, subscriptions} = setup();
  await send(deps, event({eventId: 'evt_s2', sequence: 2, occurredAt: at(8), status: 'past_due'}));
  const older = await send(deps, event({eventId: 'evt_s1', sequence: 1, occurredAt: at(9), status: 'active'}));
  assert.equal(older.code, 'OUT_OF_ORDER');
  assert.equal(subscriptions.get('sub-tenant-a')!.status, 'past_due');
});

test('stale and future-dated events are rejected and remembered', async () => {
  const {deps, subscriptions} = setup(at(10));
  const before = subscriptions.get('sub-tenant-a');
  const stale = await send(deps, event({eventId: 'evt_old', occurredAt: at(10 - policy.staleEventMaxAgeHours / 24 - 1)}));
  assert.equal(stale.status, 'rejected');
  assert.equal(stale.code, 'STALE_EVENT');
  assert.equal(stale.httpStatus, 200, 'acknowledged so the provider stops retrying');
  assert.equal((await send(deps, event({eventId: 'evt_old', occurredAt: at(1)}))).status, 'duplicate');
  const future = await send(deps, event({eventId: 'evt_future', occurredAt: at(11)}));
  assert.equal(future.code, 'FUTURE_EVENT');
  assert.equal(subscriptions.get('sub-tenant-a'), before);
});

test('webhooks cannot cross tenants or touch unlinked subscriptions', async () => {
  const {deps, subscriptions} = setup();
  const b = subscriptions.get('sub-tenant-b');
  const claimed = await send(deps, event({eventId: 'evt_x', providerSubscriptionRef: 'ps_b', claimedTenantId: 'tenant-a', status: 'cancelled', planId: 'pro'}));
  assert.equal(claimed.code, 'TENANT_MISMATCH');
  assert.equal(subscriptions.get('sub-tenant-b'), b);
  const unknown = await send(deps, event({eventId: 'evt_y', providerSubscriptionRef: 'ps_nobody'}));
  assert.equal(unknown.code, 'UNKNOWN_SUBSCRIPTION');
  const otherProvider = await send(deps, event({eventId: 'evt_z', provider: 'otherpay'}));
  assert.equal(otherProvider.code, 'PROVIDER_MISMATCH');
  const badPlan = await send(deps, event({eventId: 'evt_p', planId: 'platinum'}));
  assert.equal(badPlan.code, 'UNKNOWN_PLAN');
});

test('a concurrent save asks the provider to retry and does not record the event', async () => {
  const {deps, subscriptions, ledger} = setup();
  subscriptions.failNextSave = true;
  const first = await send(deps, event({}));
  assert.equal(first.status, 'retry');
  assert.equal(first.httpStatus, 503);
  assert.equal(ledger.all().length, 0);
  const retry = await send(deps, event({}));
  assert.equal(retry.status, 'applied');
});

test('webhook-driven history stays append-only', async () => {
  const {deps, subscriptions} = setup();
  const start = subscriptions.get('sub-tenant-a')!;
  await send(deps, event({eventId: 'evt_1', occurredAt: at(8)}));
  const mid = subscriptions.get('sub-tenant-a')!;
  await send(deps, event({eventId: 'evt_2', occurredAt: at(9), status: 'past_due'}));
  const end = subscriptions.get('sub-tenant-a')!;
  assert.ok(isAppendOnlyAuditExtension(start.audit, mid.audit));
  assert.ok(isAppendOnlyAuditExtension(mid.audit, end.audit));
  assert.equal(end.audit.length, 3);
});
