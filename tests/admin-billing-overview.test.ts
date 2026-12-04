import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAdminBillingOverview, MODE_EXPLANATIONS, NOT_CONNECTED} from '../lib/billing/admin-overview';
import {DEFAULT_PLAN_CATALOGUE} from '../lib/billing/plans';

test('overview lists every catalogue plan and takes the mode as given', () => {
  for (const mode of ['off', 'shadow', 'enforce'] as const) {
    const overview = buildAdminBillingOverview({mode});
    assert.equal(overview.mode, mode);
    assert.equal(overview.modeExplanation, MODE_EXPLANATIONS[mode]);
    assert.deepEqual(overview.plans.map(p => p.id), DEFAULT_PLAN_CATALOGUE.plans.map(p => p.id));
  }
});

test('mode is read from the environment: unknown or unset means off', () => {
  const saved = process.env.ZAYVI_BILLING_ENFORCEMENT;
  try {
    delete process.env.ZAYVI_BILLING_ENFORCEMENT;
    assert.equal(buildAdminBillingOverview().mode, 'off');
    process.env.ZAYVI_BILLING_ENFORCEMENT = ' Shadow ';
    assert.equal(buildAdminBillingOverview().mode, 'shadow');
    process.env.ZAYVI_BILLING_ENFORCEMENT = 'banana';
    assert.equal(buildAdminBillingOverview().mode, 'off');
  } finally {
    if (saved === undefined) delete process.env.ZAYVI_BILLING_ENFORCEMENT; else process.env.ZAYVI_BILLING_ENFORCEMENT = saved;
  }
});

test('prices are never invented: undecided paid prices say so, free is free', () => {
  const overview = buildAdminBillingOverview({mode: 'off'});
  const free = overview.plans.find(p => p.id === 'free')!;
  assert.ok(free.prices.every(p => p.display === 'Free'));
  const growth = overview.plans.find(p => p.id === 'growth')!;
  assert.ok(growth.prices.every(p => p.monthlyMinorUnits === null && p.display === 'Price not set (owner decision)'));
  assert.ok(overview.plans.every(p => p.limitsAreAssumptions));
  assert.equal(overview.policyIsAssumption, true);
});

test('a price that exists but is unapproved is flagged as an assumption', () => {
  const plan = DEFAULT_PLAN_CATALOGUE.plans[1];
  const catalogue = {...DEFAULT_PLAN_CATALOGUE, plans: [{...plan, prices: {...plan.prices, GB: {...plan.prices.GB, monthlyMinorUnits: 1250}}}]};
  const gb = buildAdminBillingOverview({catalogue, mode: 'off'}).plans[0].prices.find(p => p.market === 'GB')!;
  assert.equal(gb.display, '£12.50 per month');
  assert.equal(gb.assumption, true);
});

test('the not-connected list names the four missing pieces and who supplies them', () => {
  assert.deepEqual(NOT_CONNECTED.map(i => i.id), ['subscription-store', 'provider-webhook', 'lambda-checks', 'prices']);
  assert.ok(NOT_CONNECTED.every(i => i.owner.length > 0));
});

test('overview has no subscriber or revenue fields', () => {
  assert.doesNotMatch(JSON.stringify(buildAdminBillingOverview({mode: 'off'})), /subscriber|revenue/i);
});
