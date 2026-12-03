import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {
  buildCandidates,
  createMarketplaceRankingConnector,
  createSupplierFeedConnector,
  fixtureSourcePort,
  normaliseGtin,
  normaliseTitle,
  normaliseBrand,
  runImport,
  titleSimilarity,
  FUZZY_MERGE_THRESHOLD,
  type ImportResult,
} from '../lib/discovery';

const fixture = (name: string) => readFileSync(join(process.cwd(), 'tests/fixtures/discovery', name), 'utf8');
const RETRIEVED = '2026-12-01T08:00:00Z';

const northfield = createSupplierFeedConnector({
  sourceName: 'Northfield Wholesale feed (fixture)', licenceNote: 'Fixture data for tests; no real supplier.',
  supplierId: 'sup-northfield', supplierName: 'Northfield Wholesale', market: 'GB',
});
const brightway = createSupplierFeedConnector({
  sourceName: 'Brightway Trading feed (fixture)', licenceNote: 'Fixture data for tests; no real supplier.',
  supplierId: 'sup-brightway', supplierName: 'Brightway Trading', market: 'GB',
});
const ranking = createMarketplaceRankingConnector({
  sourceName: 'Example marketplace best sellers (fixture)', licenceNote: 'Fixture data; real use needs the marketplace terms checked.',
});

async function importAll(): Promise<ImportResult[]> {
  return Promise.all([
    runImport(northfield, fixtureSourcePort({format: 'csv', body: fixture('supplier-feed-northfield-gb.csv'), sourceRef: 'northfield-2026-12-01.csv', retrievedAt: RETRIEVED})),
    runImport(brightway, fixtureSourcePort({format: 'json', body: fixture('supplier-feed-brightway-gb.json'), sourceRef: 'brightway-weekly', retrievedAt: RETRIEVED})),
    runImport(ranking, fixtureSourcePort({format: 'json', body: fixture('marketplace-ranking-gb.json'), sourceRef: 'bestsellers-kitchen-gb', retrievedAt: RETRIEVED})),
  ]);
}

test('imports are deterministic: same input gives the same records and candidates', async () => {
  const first = await importAll();
  const second = await importAll();
  assert.deepEqual(second, first);
  assert.deepEqual(buildCandidates(second), buildCandidates(first));
  // Input order does not change the candidates either.
  assert.deepEqual(buildCandidates([...first].reverse()), buildCandidates(first));
});

test('every record keeps provenance, timestamps and licence notes; bad rows are rejected with reasons', async () => {
  const [feed, bright, rank] = await importAll();
  assert.equal(feed.records.length, 3);
  assert.deepEqual(feed.rejected.map(item => item.reference), ['NF-102', 'NF-104']);
  assert.match(feed.rejected[0].errors.join(' '), /currency must be GBP/);
  assert.match(feed.rejected[1].errors.join(' '), /unitCost must be a number/);
  for (const record of [...feed.records, ...bright.records, ...rank.records]) {
    assert.equal(record.retrievedAt, RETRIEVED);
    assert.ok(record.sourceName && record.sourceRef && record.licenceNote);
    assert.match(record.recordKey, /^src_[0-9a-f]{16}$/);
  }
  assert.equal(bright.records[0].observedAt, '2026-11-28T09:00:00Z');
  assert.equal(rank.records[0].observedAt, '2026-11-30T06:00:00Z');
  assert.equal(rank.records[0].rawMetrics.rank, 12);
  // A price in USD is rejected for the GB market rather than silently converted.
  assert.match(rank.rejected[0].errors.join(' '), /price currency must be GBP/);
  // Missing lead time stays missing (null), not zero.
  const mat = feed.observations.find(item => item.identifiers.supplierRef === 'NF-103');
  assert.equal(mat?.offer?.leadTimeDays, null);
  assert.equal(mat?.offer?.stockStatus, 'unknown');
});

test('normalisation of identifiers, titles and brands', () => {
  assert.equal(normaliseGtin('5012345678900'), '05012345678900');
  assert.equal(normaliseGtin('05012345678900'), '05012345678900');
  assert.equal(normaliseGtin('501-2345678900'), '05012345678900');
  assert.equal(normaliseGtin('601234567897'), '00601234567897');
  assert.equal(normaliseGtin('5012345678901'), null, 'bad check digit');
  assert.equal(normaliseGtin('abc'), null);
  assert.equal(normaliseTitle('Insulated Lunch Box 500 ml - Black!'), 'insulated lunch box 500ml black');
  assert.equal(normaliseTitle('Bottle 1.5 L'), 'bottle 1.5l');
  assert.equal(normaliseBrand('Oakhurst Ltd.'), 'oakhurst');
  assert.ok(titleSimilarity(normaliseTitle('Bamboo Cutting Board Set'), normaliseTitle('Bamboo Cuting Board Set')) >= FUZZY_MERGE_THRESHOLD);
  assert.ok(titleSimilarity(normaliseTitle('Bamboo Cutting Board Set'), normaliseTitle('Steel Water Bottle')) < 0.5);
});

test('dedupe merges by GTIN and fuzzy title, keeps all provenance, and flags near misses', async () => {
  const candidates = buildCandidates(await importAll());
  const lunch = candidates.find(item => item.identifiers.gtins.includes('05012345678900'));
  assert.ok(lunch);
  // Two supplier offers and one marketplace listing merged, with all three sources kept.
  assert.equal(lunch.observations.length, 3);
  assert.equal(lunch.sources.length, 3);
  assert.deepEqual(new Set(lunch.sources.map(item => item.sourceName)).size, 3);
  assert.ok(lunch.mergeLog.every(entry => entry.reason === 'gtin'));
  assert.deepEqual(lunch.identifiers.supplierSkus, ['sup-brightway::KVLUNCH500BLK', 'sup-northfield::LB500BLK']);

  const board = candidates.find(item => item.identifiers.listingRefs.includes('MKT-GB-1003'));
  assert.ok(board);
  assert.equal(board.observations.length, 3);
  assert.ok(board.mergeLog.some(entry => entry.reason === 'fuzzy_title' && (entry.similarity ?? 0) >= FUZZY_MERGE_THRESHOLD));

  // Same title, different valid GTIN: a different product, never merged, but flagged.
  const other = candidates.find(item => item.identifiers.gtins.includes('05012345678917'));
  assert.ok(other);
  assert.notEqual(other.candidateId, lunch.candidateId);
  assert.ok(lunch.possibleDuplicates.some(item => item.otherCandidateId === other.candidateId));
  assert.ok(other.possibleDuplicates.some(item => item.otherCandidateId === lunch.candidateId));

  for (const candidate of candidates) assert.equal(candidate.status, 'pending_review');
  // Total observations are preserved across candidates.
  const imports = await importAll();
  const observationCount = imports.reduce((sum, item) => sum + item.observations.length, 0);
  assert.equal(candidates.reduce((sum, item) => sum + item.observations.length, 0), observationCount);
});

test('an observation without a source record is refused', async () => {
  const [feed] = await importAll();
  assert.throws(() => buildCandidates([{...feed, records: []}]), /provenance is required/);
});
