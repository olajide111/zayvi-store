import test from 'node:test';
import assert from 'node:assert/strict';
import {formatDescription} from '../lib/storefront-description';

const real = 'Overview: 1. Tea water separation design, you can use the tea warehouse to make tea 2. Sealed and leak-proof design, no water leakage when inverted and shaken 3. High borosilicate glass, durable, heat-resistant 4. Stainless steel tea strainer, easily block tea dregs Specification: Product Category: Tea Cup Style: New Chinese Function: heat preservation Structure: Tea water separation Shape: cylindrical Cup accessories: with rope Capacity: 400-450ML Material: high borosilicate Package Content : Glass teacup *1 Size information: Product picture:';

test('a run-on supplier description becomes highlights, specs and box contents', () => {
  const d = formatDescription(real);
  assert.equal(d.points.length, 4);
  assert.match(d.points[1], /^Sealed and leak-proof/);
  assert.equal(d.intro, '');
  assert.deepEqual(d.specs.slice(0, 3), [
    {label: 'Product Category', value: 'Tea Cup'},
    {label: 'Style', value: 'New Chinese'},
    {label: 'Function', value: 'heat preservation'},
  ]);
  assert.ok(d.specs.some((s) => s.label === 'Capacity' && s.value === '400-450ML'));
  assert.equal(d.box, 'Glass teacup *1');
});

test('plain text stays as it is, and empty input is safe', () => {
  const d = formatDescription('A simple steel flask.');
  assert.equal(d.intro, 'A simple steel flask.');
  assert.deepEqual(d.points, []);
  assert.deepEqual(d.specs, []);
  assert.equal(formatDescription(null).raw, '');
});
