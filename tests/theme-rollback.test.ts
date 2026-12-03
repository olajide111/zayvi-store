import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendReleaseEvent, planThemeRollback, ThemeRollbackError,
  type EntitlementDecision, type ReleaseEvent, type ReleaseHistory, type RollbackCaller, type RollbackDeps, type RollbackRequest,
} from '../lib/theme-rollback';

const tenantId = 'tenant-a', storeId = 'store-a';
const owner: RollbackCaller = {tenantId, membershipId: 'member-owner', role: 'owner', active: true};

function release(sequence: number, patch: Partial<ReleaseEvent> = {}): ReleaseEvent {
  return Object.freeze({
    id: `event-${sequence}`, sequence, tenantId, storeId,
    themeVersionId: `version-${sequence}`, themeId: 'canvas', action: 'publish' as const,
    reviewStatus: 'approved' as const, referencedProductIds: [], rollbackOfEventId: null,
    actorMembershipId: 'member-owner', reason: 'Reviewed', idempotencyKey: `publish-${sequence}`,
    createdAt: `2026-12-0${sequence}T10:00:00Z`, ...patch,
  });
}
function historyOf(...events: ReleaseEvent[]): ReleaseHistory {
  return Object.freeze({tenantId, storeId, releaseSequence: events.length ? Math.max(...events.map(e => e.sequence)) : 0, events: Object.freeze(events)});
}
function deps(entitled: Record<string, EntitlementDecision> = {}, extra: Partial<RollbackDeps> = {}): RollbackDeps {
  let n = 0;
  return {
    entitlements: {checkTheme: ({themeId}) => entitled[themeId] ?? 'allowed'},
    newEventId: () => `new-${++n}`,
    now: () => '2026-12-03T12:00:00Z',
    ...extra,
  };
}
function request(history: ReleaseHistory, patch: Partial<RollbackRequest> = {}): RollbackRequest {
  return {tenantId, storeId, expectedReleaseSequence: history.releaseSequence, idempotencyKey: 'rollback-1', reason: 'New design broke the header', ...patch};
}
const rejectsWith = (code: string) => (error: unknown) => error instanceof ThemeRollbackError && error.code === code;

test('rollback picks the previous known-good release and records a new rollback event', async () => {
  const history = historyOf(release(1, {themeId: 'atelier'}), release(2, {themeId: 'canvas'}));
  const plan = await planThemeRollback(history, owner, request(history), deps());
  assert.equal(plan.kind, 'planned');
  if (plan.kind !== 'planned') return;
  assert.equal(plan.targetEvent.id, 'event-1');
  assert.equal(plan.fromEvent.id, 'event-2');
  assert.equal(plan.event.action, 'rollback');
  assert.equal(plan.event.themeVersionId, 'version-1');
  assert.equal(plan.event.themeId, 'atelier');
  assert.equal(plan.event.rollbackOfEventId, 'event-1');
  assert.equal(plan.event.sequence, 3);
  assert.equal(plan.event.actorMembershipId, 'member-owner');
  assert.deepEqual(plan.skipped, []);
});

test('blocked and unreviewed releases are skipped and surfaced, never restored', async () => {
  const history = historyOf(
    release(1, {themeId: 'atelier'}),
    release(2, {themeId: 'muse', reviewStatus: 'blocked'}),
    release(3, {themeId: 'terra', reviewStatus: 'unreviewed'}),
    release(4),
  );
  const plan = await planThemeRollback(history, owner, request(history), deps());
  assert.equal(plan.kind, 'planned');
  if (plan.kind !== 'planned') return;
  assert.equal(plan.targetEvent.id, 'event-1');
  assert.deepEqual(plan.skipped.map(s => s.eventId), ['event-3', 'event-2']);
  await assert.rejects(planThemeRollback(history, owner, request(history, {targetEventId: 'event-2'}), deps()), rejectsWith('target_not_known_good'));
  const onlyBad = historyOf(release(1, {reviewStatus: 'unknown'}), release(2));
  await assert.rejects(planThemeRollback(onlyBad, owner, request(onlyBad), deps()), (error: unknown) =>
    error instanceof ThemeRollbackError && error.code === 'no_known_good_release' && (error.details.skipped as unknown[]).length === 1);
});

test('history stays append-only: planning changes nothing and applying only appends', async () => {
  const history = historyOf(release(1, {themeId: 'atelier'}), release(2));
  const before = JSON.stringify(history);
  const plan = await planThemeRollback(history, owner, request(history), deps());
  assert.equal(JSON.stringify(history), before);
  if (plan.kind !== 'planned') return assert.fail('expected a plan');
  const after = appendReleaseEvent(history, plan.event, plan.expectedReleaseSequence);
  assert.equal(JSON.stringify(history), before);
  assert.equal(after.events.length, 3);
  assert.deepEqual(after.events.slice(0, 2), history.events);
  assert.equal(after.releaseSequence, 3);
  assert.ok(Object.isFrozen(after.events) && Object.isFrozen(plan.event));
});

test('a stale release version is rejected, including a concurrent second writer', async () => {
  const history = historyOf(release(1, {themeId: 'atelier'}), release(2));
  await assert.rejects(planThemeRollback(history, owner, request(history, {expectedReleaseSequence: 1}), deps()), (error: unknown) =>
    error instanceof ThemeRollbackError && error.code === 'stale_version' && error.status === 409 && /Refresh/.test(error.message));
  const first = await planThemeRollback(history, owner, request(history, {idempotencyKey: 'tab-1'}), deps());
  const second = await planThemeRollback(history, owner, request(history, {idempotencyKey: 'tab-2'}), deps());
  if (first.kind !== 'planned' || second.kind !== 'planned') return assert.fail('expected plans');
  const applied = appendReleaseEvent(history, first.event, first.expectedReleaseSequence);
  assert.throws(() => appendReleaseEvent(applied, second.event, second.expectedReleaseSequence), rejectsWith('stale_version'));
  assert.equal(applied.events.length, 3);
});

test('unauthorised tenant, store, inactive membership or non-owner role is rejected', async () => {
  const history = historyOf(release(1, {themeId: 'atelier'}), release(2));
  await assert.rejects(planThemeRollback(history, {...owner, tenantId: 'tenant-b'}, request(history), deps()), rejectsWith('forbidden_tenant'));
  await assert.rejects(planThemeRollback(history, {...owner, tenantId: 'tenant-b'}, request(history, {tenantId: 'tenant-b'}), deps()), rejectsWith('forbidden_tenant'));
  await assert.rejects(planThemeRollback(history, owner, request(history, {storeId: 'store-b'}), deps()), rejectsWith('forbidden_tenant'));
  await assert.rejects(planThemeRollback(history, {...owner, active: false}, request(history), deps()), rejectsWith('forbidden_tenant'));
  for (const role of ['administrator', 'store_manager', 'read_only', ''])
    await assert.rejects(planThemeRollback(history, {...owner, role}, request(history), deps()), rejectsWith('forbidden_role'));
});

test('a revoked or unconfirmed premium theme blocks rollback to it', async () => {
  const history = historyOf(release(1, {themeId: 'cinema'}), release(2));
  await assert.rejects(planThemeRollback(history, owner, request(history), deps({cinema: 'denied'})), (error: unknown) =>
    error instanceof ThemeRollbackError && error.code === 'entitlement_denied' && error.details.themeId === 'cinema');
  await assert.rejects(planThemeRollback(history, owner, request(history), deps({cinema: 'unknown'})), rejectsWith('entitlement_denied'));
  const throwing = deps({}, {entitlements: {checkTheme: () => { throw new Error('billing offline'); }}});
  await assert.rejects(planThemeRollback(history, owner, request(history), throwing), rejectsWith('entitlement_denied'));
  const odd = deps({}, {entitlements: {checkTheme: () => 'yes' as unknown as EntitlementDecision}});
  await assert.rejects(planThemeRollback(history, owner, request(history), odd), rejectsWith('entitlement_denied'));
});

test('removed products are surfaced and need explicit acknowledgement; unknown product state holds', async () => {
  const history = historyOf(release(1, {referencedProductIds: ['p1', 'p2']}), release(2));
  const products = {findUnavailableProducts: () => ['p2']};
  await assert.rejects(planThemeRollback(history, owner, request(history), deps({}, {products})), (error: unknown) =>
    error instanceof ThemeRollbackError && error.code === 'products_removed' && JSON.stringify(error.details.productIds) === '["p2"]');
  const plan = await planThemeRollback(history, owner, request(history, {acknowledgeRemovedProducts: true}), deps({}, {products}));
  assert.equal(plan.kind, 'planned');
  if (plan.kind === 'planned') assert.match(plan.warnings[0], /p2/);
  await assert.rejects(planThemeRollback(history, owner, request(history), deps()), rejectsWith('product_check_unavailable'));
});

test('repeating the same rollback request is idempotent and writes nothing new', async () => {
  const history = historyOf(release(1, {themeId: 'atelier'}), release(2));
  const plan = await planThemeRollback(history, owner, request(history), deps());
  if (plan.kind !== 'planned') return assert.fail('expected a plan');
  const applied = appendReleaseEvent(history, plan.event, plan.expectedReleaseSequence);
  const repeat = await planThemeRollback(applied, owner, request(history), deps());
  assert.equal(repeat.kind, 'already_applied');
  assert.equal(repeat.event.id, plan.event.id);
  assert.throws(() => appendReleaseEvent(applied, {...plan.event, id: 'other', sequence: 4}, 3), rejectsWith('idempotency_conflict'));
  await assert.rejects(planThemeRollback(applied, owner, request(applied, {idempotencyKey: 'publish-2'}), deps()), rejectsWith('idempotency_conflict'));
  await assert.rejects(planThemeRollback(applied, {...owner, role: 'support'}, request(history), deps()), rejectsWith('forbidden_role'));
});

test('the first release, or no release, has nothing to roll back to', async () => {
  const none = historyOf();
  await assert.rejects(planThemeRollback(none, owner, request(none), deps()), rejectsWith('nothing_to_roll_back'));
  const first = historyOf(release(1));
  await assert.rejects(planThemeRollback(first, owner, request(first), deps()), rejectsWith('nothing_to_roll_back'));
  const republished = historyOf(release(1), release(2, {themeVersionId: 'version-1'}));
  await assert.rejects(planThemeRollback(republished, owner, request(republished), deps()), rejectsWith('nothing_to_roll_back'));
});

test('inconsistent history and malformed requests fail closed', async () => {
  const good = historyOf(release(1, {themeId: 'atelier'}), release(2));
  await assert.rejects(planThemeRollback({...good, releaseSequence: 5}, owner, request(good, {expectedReleaseSequence: 5}), deps()), rejectsWith('invalid_history'));
  await assert.rejects(planThemeRollback(historyOf(release(1), release(2, {tenantId: 'tenant-b'})), owner, request(good), deps()), rejectsWith('invalid_history'));
  for (const patch of [{reason: ' '}, {idempotencyKey: ''}, {expectedReleaseSequence: -1}, {expectedReleaseSequence: 1.5}])
    await assert.rejects(planThemeRollback(good, owner, request(good, patch), deps()), rejectsWith('invalid_request'));
});
