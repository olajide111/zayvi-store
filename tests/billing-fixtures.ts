import assert from 'node:assert/strict';
import {
  createSubscription, createThemeTierResolver, DEFAULT_BILLING_POLICY, DEFAULT_PLAN_CATALOGUE,
  type BillingSubject, type Subscription,
} from '../lib/billing';

export const catalogue = DEFAULT_PLAN_CATALOGUE;
export const policy = DEFAULT_BILLING_POLICY;
export const tiers = createThemeTierResolver();
export const T0 = '2027-01-01T00:00:00.000Z';
export const at = (days: number) => new Date(Date.parse(T0) + days * 86_400_000).toISOString();

export function subscription(input: {tenantId?: string; planId?: string; status?: 'trialing' | 'active'; periodEndDays?: number | null; ref?: string} = {}): Subscription {
  const result = createSubscription({
    subscriptionId: `sub-${input.tenantId ?? 'tenant-a'}`,
    tenantId: input.tenantId ?? 'tenant-a',
    planId: input.planId ?? 'growth',
    market: 'GB',
    status: input.status ?? 'active',
    currentPeriodEnd: input.periodEndDays === null ? null : at(input.periodEndDays ?? 30),
    provider: {name: 'testpay', subscriptionRef: input.ref ?? `ps_${input.tenantId ?? 'tenant-a'}`},
  }, {actor: {type: 'merchant', id: 'membership-1'}, at: T0, reason: 'Seller chose a plan.', idempotencyKey: `create:${input.tenantId ?? 'tenant-a'}`, catalogue, policy});
  assert.ok(result.ok);
  return result.subscription;
}

export function subject(sub: Subscription | null, now = at(1), tenantId = 'tenant-a'): BillingSubject {
  return {tenantId, subscription: sub, catalogue, policy, now};
}

export const ctx = (key: string, when: string, reason = 'Test change.') => ({
  actor: {type: 'platform-admin' as const, id: 'admin-1'}, at: when, reason, idempotencyKey: key, catalogue, policy,
});
