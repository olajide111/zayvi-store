import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {
  ADMIN_CANDIDATE_LICENCE_NOTE,
  adminCandidatesToImport,
  adminSuppliersToEvidence,
  type AdminDiscoveryCandidate,
} from '../lib/discovery/from-admin-candidates';
import {
  buildAdminDiscoveryRanking,
  loadAdminDiscoveryRanking,
  RANKING_DISCLAIMER,
  RANKING_SOURCE_PATHS,
  type AdminRankingResponse,
} from '../lib/discovery/admin-ranking';

const fixture = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/discovery/admin-candidates.json'), 'utf8'));
const NOW = '2026-12-02T12:00:00Z';
const byId = (id: string) => fixture.candidates.find((item: AdminDiscoveryCandidate) => item.id === id) as AdminDiscoveryCandidate;
const ranking = (extra: Partial<Parameters<typeof buildAdminDiscoveryRanking>[0]> = {}) =>
  buildAdminDiscoveryRanking({candidates: fixture.candidates, batches: fixture.batches, suppliers: fixture.suppliers, now: NOW, ...extra});

test('adapter maps admin candidate fields and keeps feed-batch provenance', () => {
  const result = adminCandidatesToImport(fixture.candidates, {batches: fixture.batches});
  const link = Object.entries(result.links).find(([, value]) => value.adminCandidateId === 'cand-gb-001');
  assert.ok(link);
  const observation = result.observations.find(item => item.observationId === link[0]);
  assert.ok(observation);
  const record = result.records.find(item => item.recordKey === observation.sourceRecordKey);
  assert.ok(record);
  assert.equal(record.sourceKind, 'supplier_feed');
  assert.equal(record.sourceName, 'Supplier feed: Oakleaf Wholesale');
  assert.equal(record.sourceRef, 'supplier-feed-batch:batch-001 (ERP nightly export)');
  assert.equal(record.retrievedAt, '2026-11-30T22:00:00Z', 'retrieved-at is the batch createdAt');
  assert.equal(record.licenceNote, ADMIN_CANDIDATE_LICENCE_NOTE);
  assert.equal(record.licenceNote, 'supplier feed, internal use');
  assert.equal(record.rawMetrics.unitCost, 4.2);
  assert.equal(record.rawMetrics.updatedAt, '2026-12-01T09:00:00Z');
  assert.equal(record.rawMetrics.candidateStatus, 'pending_review');
  assert.equal(observation.market, 'GB');
  assert.equal(observation.title, 'Bamboo Chopping Board 30cm');
  assert.deepEqual(observation.identifiers, {supplierId: 'sup-gb-oakleaf', supplierRef: 'OL-1001', supplierSku: 'OL-CB-30'});
  assert.deepEqual(observation.offer, {
    supplierId: 'sup-gb-oakleaf', supplierName: 'Oakleaf Wholesale', currency: 'GBP', unitCost: 4.2,
    minimumOrderQuantity: 1, leadTimeDays: 3, stockStatus: 'in_stock', externalStockQuantity: 40,
  });
  assert.equal(link[1].batchId, 'batch-001');

  // NG batch matched by supplier + externalProductId (the batch has no candidate id).
  const ng = Object.values(result.links).find(value => value.adminCandidateId === 'cand-ng-001');
  assert.equal(ng?.batchId, 'batch-002');
});

test('adapter never invents values: missing stays missing and no demand, GTIN or brand is added', () => {
  const result = adminCandidatesToImport(fixture.candidates, {batches: fixture.batches});
  const link = Object.entries(result.links).find(([, value]) => value.adminCandidateId === 'cand-gb-002');
  assert.ok(link);
  const observation = result.observations.find(item => item.observationId === link[0]);
  assert.ok(observation?.offer);
  assert.equal(observation.offer.unitCost, null);
  assert.equal(observation.offer.leadTimeDays, null);
  assert.equal(observation.offer.externalStockQuantity, null);
  assert.equal(observation.offer.stockStatus, 'unknown');
  assert.equal(observation.identifiers.supplierSku, undefined, 'a null SKU is not replaced');
  const record = result.records.find(item => item.recordKey === observation.sourceRecordKey);
  assert.equal(record?.sourceRef, 'discovery-candidate:cand-gb-002 (feed batch not found)');
  assert.equal(record?.retrievedAt, '2026-11-10T09:00:00Z', 'falls back to updatedAt when no batch matches');
  assert.equal(record?.rawMetrics.unitCost, null);
  for (const item of result.observations) {
    assert.equal(item.demand, undefined, 'supplier records carry no demand data');
    assert.equal(item.brand, undefined);
    assert.equal(item.identifiers.gtin, undefined);
    const source = fixture.candidates.find((candidate: AdminDiscoveryCandidate) => candidate.id === result.links[item.observationId].adminCandidateId);
    for (const key of ['unitCost', 'leadTimeDays', 'externalStockQuantity', 'minimumOrderQuantity'] as const) {
      assert.equal(item.offer?.[key], source[key] ?? null, `${key} copied exactly`);
    }
  }
});

test('adapter refuses unknown markets and currency mismatches, keeps raw stock values, and is repeatable', () => {
  const result = adminCandidatesToImport(fixture.candidates, {batches: fixture.batches});
  assert.deepEqual(result.notImported.map(item => item.adminCandidateId), ['cand-xx-001']);
  assert.match(result.notImported[0].reasons.join(' '), /not GB or NG/);

  const mismatch = adminCandidatesToImport([{...byId('cand-gb-001'), currency: 'NGN'}]);
  assert.equal(mismatch.observations.length, 0);
  assert.match(mismatch.notImported[0].reasons.join(' '), /does not match the GB market/);

  const odd = adminCandidatesToImport([{...byId('cand-gb-001'), stockStatus: 'backordered'}]);
  assert.equal(odd.observations[0].offer?.stockStatus, 'unknown');
  assert.equal(odd.records[0].rawMetrics.stockStatus, 'backordered', 'the raw value is kept for the reviewer');

  const reversed = adminCandidatesToImport([...fixture.candidates].reverse(), {batches: [...fixture.batches].reverse()});
  assert.deepEqual(reversed, result);
});

test('supplier verification evidence uses only statuses the engine understands', () => {
  assert.deepEqual(adminSuppliersToEvidence([...fixture.suppliers, {id: 'sup-x', verificationStatus: 'suspended'}]), [
    {supplierId: 'sup-gb-oakleaf', verificationStatus: 'verified'},
    {supplierId: 'sup-gb-riverside', verificationStatus: 'pending'},
    {supplierId: 'sup-ng-lagos', verificationStatus: 'verified'},
  ]);
});

test('ranking lists missing data and confidence, groups duplicates with all provenance, and requires review', () => {
  const result = ranking();
  assert.equal(result.reviewRequired, true);
  assert.equal(result.readOnly, true);
  assert.equal(result.disclaimer, RANKING_DISCLAIMER);
  assert.deepEqual(result.items.map(item => [item.market, item.rank, item.title]), [
    ['GB', 1, 'Bamboo Chopping Board 30cm'],
    ['NG', 1, 'Rechargeable Desk Fan'],
  ]);
  for (const item of result.items) {
    assert.equal(item.reviewRequired, true);
    assert.equal(item.reviewHref, '/admin/discovery');
    assert.equal(item.score, null, 'no overall score without demand and margin evidence');
    assert.equal(item.confidence, 'low');
    assert.equal(item.demandDataAvailable, false);
    assert.ok(item.missingData.includes('demand: marketplace sales rank or stated weekly units'));
    assert.ok(item.missingData.some(field => field.startsWith('margin:')));
    assert.equal(item.factors.length, 7);
    assert.ok(item.explanation.some(sentence => /for human review/.test(sentence)));
  }
  const board = result.items[0];
  assert.equal(board.duplicateGroup.size, 2);
  assert.deepEqual(board.duplicateGroup.mergeReasons, ['fuzzy_title']);
  assert.deepEqual(board.duplicateGroup.members.map(member => member.adminCandidateId), ['cand-gb-001', 'cand-gb-002']);
  assert.deepEqual(board.duplicateGroup.provenance.map(source => source.sourceRef).sort(), [
    'discovery-candidate:cand-gb-002 (feed batch not found)',
    'supplier-feed-batch:batch-001 (ERP nightly export)',
  ]);
  assert.ok(board.duplicateGroup.provenance.every(source => source.licenceNote === 'supplier feed, internal use'));
  assert.ok(board.confidenceReasons.some(reason => /older than/.test(reason)), 'the stale Riverside record lowers confidence');
  const supplier = board.factors.find(factor => factor.factor === 'supplierReliability');
  assert.deepEqual(supplier?.evidence, ['Supplier Oakleaf Wholesale verification: verified']);

  // Already-decided candidates are shown but not re-scored.
  assert.deepEqual(result.alreadyReviewed.map(item => [item.adminCandidateId, item.status]), [
    ['cand-gb-003', 'approved'],
    ['cand-gb-004', 'rejected'],
  ]);
  const rankedIds = result.items.flatMap(item => item.pendingAdminCandidateIds);
  assert.ok(!rankedIds.includes('cand-gb-003') && !rankedIds.includes('cand-gb-004'));
  assert.deepEqual(result.notRanked.map(item => item.adminCandidateId), ['cand-xx-001']);
});

test('market filter and a missing supplier list both stay honest', () => {
  const gb = ranking({market: 'GB'});
  assert.equal(gb.market, 'GB');
  assert.ok(gb.items.every(item => item.market === 'GB'));
  assert.ok(gb.alreadyReviewed.every(item => item.market === 'GB'));

  const noSuppliers = ranking({suppliers: []});
  const supplier = noSuppliers.items[0].factors.find(factor => factor.factor === 'supplierReliability');
  assert.equal(supplier?.score, null);
  assert.ok(supplier?.missing.some(field => /verification status/.test(field)));
});

test('loader only reads the same AWS records as the sibling routes and performs no writes', async () => {
  const calls: Array<{path: string; args: number}> = [];
  const port = {
    get: async (path: string, ...rest: unknown[]) => {
      calls.push({path, args: rest.length});
      const data = path.startsWith('/discovery-candidates') ? {candidates: fixture.candidates}
        : path === '/supplier-feed/batches' ? {batches: fixture.batches}
          : {suppliers: fixture.suppliers};
      return {ok: true, status: 200, data};
    },
  };
  assert.deepEqual(Object.keys(port), ['get'], 'the port has a single read method');
  const result = await loadAdminDiscoveryRanking(port, {now: NOW});
  assert.equal(result.status, 200);
  assert.deepEqual(calls.map(call => call.path).sort(), Object.values(RANKING_SOURCE_PATHS).sort());
  assert.ok(calls.every(call => call.args === 0), 'no method or body is passed');
  assert.deepEqual((result.body as AdminRankingResponse).items.length, 2);

  const failing = await loadAdminDiscoveryRanking({get: async path => path.startsWith('/discovery-candidates')
    ? {ok: false, status: 503, data: {error: 'Backend down'}} : {ok: true, status: 200, data: {}}}, {now: NOW});
  assert.equal(failing.status, 503);
  assert.deepEqual(failing.body, {error: 'Backend down'});

  const partial = await loadAdminDiscoveryRanking({get: async path => path.startsWith('/discovery-candidates')
    ? {ok: true, status: 200, data: {candidates: fixture.candidates}} : {ok: false, status: 500, data: null}}, {now: NOW});
  assert.equal(partial.status, 200);
  assert.equal((partial.body as AdminRankingResponse).dataWarnings.length, 2);
});

test('new discovery-hook files contain no approve, reject, publish or write calls', () => {
  const files = [
    'lib/discovery/from-admin-candidates.ts',
    'lib/discovery/admin-ranking.ts',
    'app/api/admin/discovery/ranking/route.ts',
    'app/admin/discovery/ranking/page.tsx',
    'components/admin/DiscoveryRankingView.tsx',
  ];
  for (const file of files) {
    const code = readFileSync(join(process.cwd(), file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\/approve|\/reject/, `${file} must not call the approve or reject APIs`);
    assert.doesNotMatch(code, /method\s*:|["'](POST|PUT|PATCH|DELETE)["']/, `${file} must not send write requests`);
    assert.doesNotMatch(code, /\bpublish\w*\s*\(|autoPublish|recordReviewDecision|createPendingReview/i, `${file} must not publish or record decisions`);
  }
  const route = readFileSync(join(process.cwd(), 'app/api/admin/discovery/ranking/route.ts'), 'utf8');
  assert.deepEqual([...route.matchAll(/export (?:async )?(?:function|const) (\w+)/g)].map(match => match[1]), ['runtime', 'dynamic', 'GET']);
  assert.ok(route.indexOf('hasAdminSession(request)') < route.indexOf('loadAdminDiscoveryRanking('), 'auth guard runs before any data load');
  assert.match(route, /callZayviAwsApi\(path\)/, 'AWS is called with the default GET method only');
});
