import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {interestForProduct, parseSavedInterest, parseTrendsCsv, summariseInterest} from '../lib/discovery/search-interest';

const weeks = (values: Array<number | string>) => values.map((v, i) => `2026-${String(Math.floor(i / 4) + 1).padStart(2, '0')}-${String((i % 4) * 7 + 1).padStart(2, '0')},${v}`).join('\n');
const csv = (values: Array<number | string>) => `Category: All categories\n\nWeek,water bottle: (United Kingdom)\n${weeks(values)}\n`;

test('Google Trends CSV is parsed, including the header term and "<1" values', () => {
  const parsed = parseTrendsCsv(csv([10, 12, 11, 13, 20, 22, 25, '<1', 30]));
  assert.ok(parsed.ok);
  assert.equal(parsed.ok && parsed.interest.term, 'water bottle');
  assert.equal(parsed.ok && parsed.interest.points.length, 9);
  assert.equal(parsed.ok && parsed.interest.points[7].value, 0.5);
});

test('bad files are refused in plain words', () => {
  assert.equal(parseTrendsCsv('hello').ok, false);
  assert.equal(parseTrendsCsv(csv([1, 2, 3])).ok, false, 'fewer than 8 weeks');
  assert.equal(parseTrendsCsv(csv([1, 2, 3, 4, 5, 6, 7, 8, 9]), '   ').ok, true, 'blank override falls back to the header term');
  assert.equal(parseTrendsCsv('Week,x\n2026-01-01,500\n').ok, false, 'values over 100 are ignored');
});

test('direction compares the last 4 weeks with the 4 before; within 15% is steady', () => {
  const p = (values: number[]) => { const r = parseTrendsCsv(csv(values)); assert.ok(r.ok); return summariseInterest(r.ok ? r.interest.points : []); };
  assert.equal(p([10, 10, 10, 10, 20, 20, 20, 20]).direction, 'rising');
  assert.equal(p([20, 20, 20, 20, 10, 10, 10, 10]).direction, 'falling');
  assert.equal(p([20, 20, 20, 20, 21, 21, 21, 21]).direction, 'steady');
  assert.equal(p([20, 20, 20, 20, 21, 21, 21, 21]).changePercent, 5);
});

test('products match saved words; the longest matching word wins; no match is null', () => {
  const saved = [{term: 'bottle', points: []}, {term: 'water bottle', points: []}];
  assert.equal(interestForProduct('Silicone folding Water Bottle 500ml', saved)?.term, 'water bottle');
  assert.equal(interestForProduct('Dog bowl', saved), null);
});

test('saved data from the browser is validated', () => {
  assert.deepEqual(parseSavedInterest('x'), []);
  assert.equal(parseSavedInterest([{term: 'a', points: [{date: '2026-01-01', value: 3}, {date: 1, value: 'x'}]}])[0].points.length, 1);
});

test('search interest never feeds the score: it is not read by scoring or the ranking route', () => {
  for (const file of ['lib/discovery/scoring.ts', 'lib/discovery/admin-ranking.ts', 'app/api/admin/discovery/ranking/route.ts']) {
    assert.ok(!/search-interest/.test(readFileSync(join(process.cwd(), file), 'utf8')), file);
  }
});
