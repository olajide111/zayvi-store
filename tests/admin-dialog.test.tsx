import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';
import {useAdminDialog} from '../components/admin/useAdminDialog';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

function sources(dir: string, found: string[] = []) {
  for (const name of readdirSync(join(root, dir))) {
    const relative = `${dir}/${name}`;
    if (statSync(join(root, relative)).isDirectory()) sources(relative, found);
    else if (/\.(ts|tsx)$/.test(name)) found.push(relative);
  }
  return found;
}

test('no page uses the browser pop-ups; every step goes through the in-page dialog', () => {
  for (const file of [...sources('app'), ...sources('components'), ...sources('lib')]) {
    if (file === 'components/admin/useAdminDialog.tsx') continue; // its comment names them
    assert.doesNotMatch(read(file), /\bwindow\.(prompt|confirm|alert)\(|(^|[^.\w])(prompt|alert)\(/m, `${file} uses a browser pop-up`);
  }
});

test('a page that asks questions renders the dialog once', () => {
  for (const file of sources('app')) {
    const text = read(file);
    if (!/useAdminDialog\(\)/.test(text)) continue;
    assert.equal(text.match(/\{ask\.dialog\}/g)?.length, 1, `${file} renders {ask.dialog} exactly once`);
  }
});

test('the dialog is closed (renders no fields) until a question is asked', () => {
  function Probe() {
    const ask = useAdminDialog();
    return <main>{ask.dialog}</main>;
  }
  const html = renderToStaticMarkup(<Probe />);
  assert.match(html, /<dialog/);
  assert.doesNotMatch(html, /<input|<textarea|<form/);
});

test('the dialog source: labelled fields, inline errors, safe default focus, touch-size buttons', () => {
  const text = read('components/admin/useAdminDialog.tsx');
  assert.match(text, /<label htmlFor=\{id\}/);
  assert.match(text, /role="alert"/);
  assert.match(text, /aria-invalid/);
  assert.match(text, /showModal\(\)/);
  assert.match(text, /onCancel=/, 'Escape closes it and settles the promise');
  assert.match(text, /cancel\.current\)\?\.focus\(\)/, 'a plain question starts on the safe choice');
  assert.match(text, /min-h-11/);
});

test('every clickable thing shows the hand cursor, and disabled controls say not allowed', () => {
  const css = read('app/globals.css');
  assert.match(css, /a\[href\][\s\S]*?cursor:\s*pointer/);
  for (const selector of ['button:not(:disabled)', 'select:not(:disabled)', 'summary', '[role="button"]']) {
    assert.ok(css.includes(selector), `${selector} is covered`);
  }
  assert.match(css, /button:disabled[\s\S]*?cursor:\s*not-allowed/);
  assert.match(css, /@layer base/);
});
