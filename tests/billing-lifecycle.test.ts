import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceSubscriptionClock, canAddProduct, canUseTheme, isAppendOnlyAuditExtension, resolveEntitlements,
  SUBSCRIPTION_STATUSES, SUBSCRIPTION_TRANSITIONS, transitionSubscription,
} from '../lib/billing';
import {at, catalogue, ctx, policy, subject, subscription, tiers} from './billing-fixtures';

test('transition table is explicit and rejects undefined moves', () => {
  for (const status of SUBSCRIPTION_STATUSES) assert.ok(Array.isArray(SUBSCRIPTION_TRANSITIONS[status]));
  assert.ok(Object.isFrozen(SUBSCRIPTION_TRANSITIONS));
  const active = subscription();
  const bad = transitionSubscription(active, {to: 'grace'}, ctx('k1', at(1)));
  assert.deepEqual(bad.ok, false);
  assert.equal((bad as {code: string}).code, 'INVALID_TRANSITION');
  const unknownPlan = transitionSubscription(active, {to: 'active', planId: 'platinum'}, ctx('k2', at(1)));
  assert.equal((unknownPlan as {code: string}).code, 'UNKNOWN_PLAN');
  const noReason = transitionSubscription(active, {to: 'past_due'}, {...ctx('k3', at(1)), reason: ' '});
  assert.equal((noReason as {code: string}).code, 'INVALID_INPUT');
});

test('transitions are idempotent by key and no-ops add no audit entries', () => {
  const active = subscription();
  const first = transitionSubscription(active, {to: 'past_due'}, ctx('pay-fail-1', at(2)));
  assert.ok(first.ok && first.changed);
  const again = transitionSubscription(first.subscription, {to: 'past_due'}, ctx('pay-fail-1', at(2)));
  assert.ok(again.ok && again.duplicate && !again.changed);
  assert.equal(again.subscription, first.subscription);
  const sameState = transitionSubscription(first.subscription, {to: 'past_due'}, ctx('pay-fail-2', at(3)));
  assert.ok(sameState.ok && !sameState.changed && !sameState.duplicate);
  assert.equal(sameState.subscription.audit.length, first.subscription.audit.length);
});

test('audit trail is append-only, frozen and records actor, time and reason', () => {
  const s0 = subscription();
  const s1 = transitionSubscription(s0, {to: 'past_due'}, ctx('a', at(2), 'Card declined.'));
  assert.ok(s1.ok);
  const s2 = transitionSubscription(s1.subscription, {to: 'active', currentPeriodEnd: at(62)}, ctx('b', at(3), 'Payment recovered.'));
  assert.ok(s2.ok);
  const audit = s2.subscription.audit;
  assert.equal(audit.length, 3);
  assert.deepEqual(audit.map(e => e.sequence), [1, 2, 3]);
  assert.deepEqual(audit.map(e => e.to.status), ['active', 'past_due', 'active']);
  assert.equal(audit[1].reason, 'Card declined.');
  assert.equal(audit[1].actor.id, 'admin-1');
  assert.equal(audit[1].at, at(2));
  assert.ok(isAppendOnlyAuditExtension(s0.audit, s1.subscription.audit));
  assert.ok(isAppendOnlyAuditExtension(s1.subscription.audit, audit));
  assert.equal(s0.audit.length, 1, 'earlier records are not mutated');
  assert.equal(s0.status, 'active');
  assert.ok(Object.isFrozen(audit) && Object.isFrozen(audit[0]) && Object.isFrozen(s2.subscription));
  assert.throws(() => { (audit as unknown as unknown[]).push({}); });
  assert.throws(() => { (audit[0] as {reason: string}).reason = 'rewritten'; });
  // A rewritten history is detected.
  const tampered = [audit[0], {...audit[1], reason: 'edited'}, audit[2]];
  assert.equal(isAppendOnlyAuditExtension(audit, tampered), false);
  assert.equal(isAppendOnlyAuditExtension(audit, audit.slice(0, 2)), false);
});

test('trial expiry: full access during trial, denied afterwards, clock transition audited once', () => {
  const trial = subscription({status: 'trialing', planId: 'growth', periodEndDays: null});
  const trialDays = catalogue.plans.find(p => p.id === 'growth')!.trialDays;
  assert.equal(trial.trialEndsAt, at(trialDays));
  const premium = 'cinema';
  assert.equal(canUseTheme(subject(trial, at(trialDays - 1)), premium, tiers).allowed, true);

  // Access is denied after expiry even if the scheduled job has not run yet.
  const late = subject(trial, at(trialDays + 1));
  assert.equal((canAddProduct(late, 0) as {code: string}).code, 'TRIAL_EXPIRED');
  assert.equal(trial.status, 'trialing', 'checks never mutate the stored record');

  const advanced = advanceSubscriptionClock(trial, at(trialDays + 1), {catalogue, policy});
  assert.equal(advanced.status, 'expired');
  const last = advanced.audit[advanced.audit.length - 1];
  assert.equal(last.actor.type, 'system');
  assert.equal(last.at, at(trialDays));
  assert.match(last.reason, /trial ended/i);
  const twice = advanceSubscriptionClock(advanced, at(trialDays + 5), {catalogue, policy});
  assert.equal(twice, advanced, 'running the clock again changes nothing');

  // Converting before the end keeps access.
  const paid = transitionSubscription(trial, {to: 'active', currentPeriodEnd: at(40)}, {...ctx('convert', at(trialDays - 1)), actor: {type: 'provider', id: 'testpay'}});
  assert.ok(paid.ok);
  assert.equal(resolveEntitlements(subject(paid.subscription, at(trialDays + 1))).allowed, true);
});

test('cancellation keeps access until the paid period ends, then expires', () => {
  const sub = subscription({periodEndDays: 30});
  const cancelled = transitionSubscription(sub, {to: 'cancelled'}, {...ctx('cancel', at(5), 'Seller cancelled.'), actor: {type: 'merchant', id: 'membership-1'}});
  assert.ok(cancelled.ok);
  assert.equal(resolveEntitlements(subject(cancelled.subscription, at(29))).allowed, true);
  const after = resolveEntitlements(subject(cancelled.subscription, at(31)));
  assert.equal((after as {code: string}).code, 'SUBSCRIPTION_EXPIRED');
});
