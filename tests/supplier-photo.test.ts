import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {supplierPhotoFor} from '../lib/discovery/supplier-photo';
import {cleanPermissionNote, isUsablePermissionNote, MAX_PERMISSION_LENGTH} from '../lib/discovery/photo-permission';

const list = [
  {name: 'Glass Water Bottle', imageUrl: 'https://cc-west-usa.oss-accelerate.aliyuncs.com/a.jpg'},
  {name: 'Silicone Bottle', imageUrl: 'http://insecure.example/b.jpg'},
  {name: 'No photo', imageUrl: null},
];

test('supplier photo matches the full product name, ignoring case and punctuation', () => {
  assert.equal(supplierPhotoFor('glass water-bottle', list), list[0].imageUrl);
  assert.equal(supplierPhotoFor('Glass', list), null, 'partial names never match');
});

test('only https photos are offered, and bad input is safe', () => {
  assert.equal(supplierPhotoFor('Silicone Bottle', list), null);
  assert.equal(supplierPhotoFor('No photo', list), null);
  assert.equal(supplierPhotoFor('', list), null);
  assert.equal(supplierPhotoFor('x', 'nope'), null);
});

test('the saved permission note needs 10 characters and is capped', () => {
  assert.equal(isUsablePermissionNote('short'), false);
  assert.equal(isUsablePermissionNote('  CJ email 5 Dec 2026  '), true);
  assert.equal(cleanPermissionNote('a'.repeat(5000)).length, MAX_PERMISSION_LENGTH);
  assert.equal(cleanPermissionNote(42), '');
});

test('one-click approve sends the saved note as the image evidence, and stays hidden without it', () => {
  const page = readFileSync(join(process.cwd(), 'app/admin/discovery/page.tsx'), 'utf8');
  assert.match(page, /isUsablePermissionNote\(permissionNote\)/);
  assert.match(page, /approve\(candidate, permissionNote\)/);
  assert.match(page, /Approve with supplier photo/);
});
