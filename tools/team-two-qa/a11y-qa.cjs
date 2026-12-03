#!/usr/bin/env node
/**
 * Zayvi visual + accessibility QA runner (Team Two, package a11y-qa).
 *
 * What it does, per theme x screen x viewport (phone 390x844, tablet 820x1180, desktop 1440x900):
 *   - screenshot (PNG to OUT_DIR/raw, later compressed by the caller)
 *   - axe-core run for WCAG 2.0/2.1/2.2 A + AA rules
 *   - horizontal-scroll check (phone only counts as pass/fail, others recorded)
 *   - tap-target check: visible interactive elements smaller than 24x24 CSS px (non-inline)
 *   - keyboard check (desktop only): press Tab up to 120 times, count distinct focusable
 *     elements reached and how many show NO visible focus indicator
 *   - reduced-motion check: compare running infinite/long animations with and without
 *     prefers-reduced-motion: reduce
 *
 * Usage (needs a running dev or production server and axe-core installed somewhere):
 *   AXE_PATH=/path/to/node_modules/axe-core/axe.min.js \
 *   BASE_URL=http://localhost:3111 OUT_DIR=./qa-out \
 *   ZAYVI_UPLOAD_SECRET=... ZAYVI_ADMIN_PASSWORD=... \   (same throwaway values the server was started with)
 *   node tools/team-two-qa/a11y-qa.cjs [--themes=mayfair,camden] [--views=home,product] [--routes=/admin/themes,/admin/themes/mayfair/demo] [--motion=expressive] [--quick] [--interact]
 *
 * It never uses real credentials: the admin cookie is minted from the throwaway values
 * you start the LOCAL server with. Do not point it at production.
 */
const { chromium } = require('playwright');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE_URL || 'http://localhost:3111';
const OUT = path.resolve(process.env.OUT_DIR || './qa-out');
const AXE = process.env.AXE_PATH || require.resolve('axe-core/axe.min.js');
const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').split('=')[1] || d;
const MOTION = arg('motion', '');
const quick = process.argv.includes('--quick');
const VIEWPORTS = { phone: [390, 844], tablet: [820, 1180], desktop: [1440, 900] };
const ROUTES = arg('routes', '').split(',').filter(Boolean); // e.g. --routes=/admin/themes,/admin/themes/mayfair/demo (whole pages, no ?view)
const VIEWS = ROUTES.length ? ['page'] : arg('views', 'home,collection,product,bag').split(',');
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function adminCookie() {
  const secret = process.env.ZAYVI_UPLOAD_SECRET, pw = process.env.ZAYVI_ADMIN_PASSWORD;
  if (!secret || !pw) return null;
  const ts = Math.floor(Date.now() / 1000).toString();
  const key = crypto.createHmac('sha256', secret).update('zayvi:admin-session:v2\0').update(pw).digest();
  return `${ts}.${crypto.createHmac('sha256', key).update(ts).digest('hex')}`;
}

/** Targets: [id, path]. Public routes work with no cookie; theme routes need the local throwaway cookie. */
function targets(themeIds) {
  if (ROUTES.length) return ROUTES.map(r => [r.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, ''), r]);
  const t = [['default-pilot', '/admin/pilots/default/preview']];
  for (const id of themeIds) t.push([id, `/admin/themes/${id}/preview`]);
  return t;
}

async function pageChecks(page, vpName) {
  return page.evaluate(({ vpName }) => {
    const vis = el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
    const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[tabindex]:not([tabindex="-1"])';
    const small = [];
    for (const el of document.querySelectorAll(sel)) {
      if (!vis(el) || el.disabled) continue;
      const r = el.getBoundingClientRect();
      if (r.right < 0 || r.bottom < 0) continue;
      if (r.width >= 24 && r.height >= 24) continue;
      // WCAG 2.5.8 exception: inline links inside a sentence
      const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.parentElement && el.parentElement.textContent.trim().length > el.textContent.trim().length + 20;
      if (inline) continue;
      small.push({ tag: el.tagName.toLowerCase(), text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height), cls: String(el.className).toString().slice(0, 60) });
    }
    return {
      hScroll: document.documentElement.scrollWidth - window.innerWidth,
      smallTargets: small,
    };
  }, { vpName });
}

async function keyboardCheck(page) {
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
  const reached = new Map(); const noIndicator = [];
  let trapped = false;
  for (let i = 0; i < 120; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement; if (!el || el === document.body) return null;
      const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
      const shadow = cs.boxShadow && cs.boxShadow !== 'none';
      const key = el.tagName + '|' + (el.getAttribute('href') || '') + '|' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30) + '|' + Math.round(r.x) + ',' + Math.round(r.y + window.scrollY);
      return { key, tag: el.tagName.toLowerCase(), text: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40), outline, shadow, borderChange: false, offscreen: r.bottom < 0 || r.top > innerHeight + 5000 };
    });
    if (!info) continue;
    if (reached.has(info.key)) { if (reached.size > 3 && i > reached.size + 3) { trapped = false; break; } continue; }
    reached.set(info.key, info);
    if (!info.outline && !info.shadow) {
      // compare pixels around element before/after focus is expensive; flag for review instead
      noIndicator.push({ tag: info.tag, text: info.text });
    }
  }
  const total = await page.evaluate(() => [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]:not([tabindex="-1"])')].filter(el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && !el.disabled; }).length);
  return { reached: reached.size, totalInteractive: total, noIndicator, firstFocusIsSkipLink: [...reached.values()][0] ? /skip/i.test([...reached.values()][0].text) : false };
}

/** Keyboard-only "add to bag" flow on a product screen: Tab to the add button, press Enter,
 *  see whether a dialog/drawer opens or the page reports a change, then Escape and check focus is not lost. */
async function interactionCheck(page) {
  const find = () => page.evaluate(() => { const e = document.activeElement; return e && /\badd (to|one) [a-z ]*(bag|basket|cart|quote list)|\badd one /i.test((e.getAttribute('aria-label') || e.textContent || '')); });
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
  let hit = false;
  for (let i = 0; i < 150 && !hit; i++) { await page.keyboard.press('Tab'); hit = await find(); }
  if (!hit) return { reachedAddButton: false };
  const before = await page.evaluate(() => document.body.innerText);
  await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  const after = await page.evaluate(() => ({ text: document.body.innerText, dialog: !!document.querySelector('[role=dialog],[role=alertdialog],dialog[open]'), live: !!document.querySelector('[aria-live],[role=status],[role=alert]') }));
  const changed = after.text !== before;
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const post = await page.evaluate(() => ({ dialogOpen: !!document.querySelector('[role=dialog],[role=alertdialog],dialog[open]'), focusLost: !document.activeElement || document.activeElement === document.body }));
  return { reachedAddButton: true, pageChangedAfterEnter: changed, dialogOpened: after.dialog, liveRegionPresent: after.live, dialogStillOpenAfterEscape: post.dialogOpen, focusLostAfterEscape: post.focusLost };
}

async function animationSnapshot(page) {
  await page.waitForTimeout(800);
  return page.evaluate(() => document.getAnimations().filter(a => {
    const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
    if (!t || a.playState !== 'running') return false;
    return t.iterations === Infinity || t.duration >= 3000;
  }).map(a => ({ name: a.animationName || a.transitionProperty || a.constructor.name, target: a.effect.target && (a.effect.target.tagName + '.' + String(a.effect.target.className).slice(0, 40)), infinite: a.effect.getComputedTiming().iterations === Infinity })));
}

(async () => {
  fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true });
  const cookie = adminCookie();
  const browser = await chromium.launch();
  const all = [];
  // theme ids: read from the registry via the gallery isn't possible without TS; accept --themes or default list
  const themeIds = arg('themes', '').split(',').filter(Boolean);
  if (!themeIds.length && !ROUTES.length) { console.error('Pass --themes=id1,id2 (see docs/team-two/a11y-qa.md for the full list)'); process.exit(1); }
  const axeSrc = fs.readFileSync(AXE, 'utf8');
  for (const [id, route] of targets(themeIds)) {
    const needsCookie = !route.startsWith('/admin/pilots/default/');
    for (const view of VIEWS) {
      for (const [vp, [w, h]] of Object.entries(VIEWPORTS)) {
        if (quick && vp === 'tablet') continue;
        const rec = { theme: id, view, viewport: vp, route: ROUTES.length ? route : `${route}?view=${view}${MOTION ? '&motion=' + MOTION : ''}` };
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
        if (needsCookie) {
          if (!cookie) { rec.status = 'not reachable (no admin session)'; all.push(rec); await ctx.close(); continue; }
          await ctx.addCookies([{ name: 'zayvi_admin_session', value: cookie, url: BASE }]);
        }
        // Throwaway: Google Fonts is unreachable in the sandbox; fail fast so pages render with fallback fonts.
        await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
        const page = await ctx.newPage();
        try {
          const resp = await page.goto(BASE + rec.route, { waitUntil: 'load', timeout: 60000 });
          rec.http = resp && resp.status();
          if (!resp || resp.status() >= 400 || new URL(page.url()).pathname === '/admin') { rec.status = `not reachable (HTTP ${rec.http}, landed ${new URL(page.url()).pathname})`; all.push(rec); await ctx.close(); continue; }
          await page.addStyleTag({ content: 'nextjs-portal{display:none !important}' }); // hide Next dev overlay
          await page.waitForTimeout(1200);
          rec.status = 'ok';
          rec.brokenImages = await page.evaluate(() => [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.currentSrc || i.src).slice(0, 5));
          rec.title = await page.title();
          rec.h1 = await page.evaluate(() => document.querySelectorAll('h1').length);
          await page.screenshot({ path: path.join(OUT, 'raw', `${id}__${view}__${vp}.png`), fullPage: false });
          await page.addScriptTag({ content: axeSrc });
          const axe = await page.evaluate(async tags => { const r = await axe.run(document, { runOnly: { type: 'tag', values: tags } }); return r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, sample: v.nodes.slice(0, 3).map(n => ({ target: n.target.join(' '), summary: (n.failureSummary || '').split('\n').slice(1, 3).join(' ').slice(0, 220) })) })); }, AXE_TAGS);
          rec.axe = axe;
          Object.assign(rec, await pageChecks(page, vp));
          if (vp === 'desktop' && !quick) rec.keyboard = await keyboardCheck(page);
          if (vp === 'desktop' && view === 'product' && process.argv.includes('--interact')) { await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(800); rec.interaction = await interactionCheck(page); }
          if (vp === 'desktop') {
            rec.animNormal = await animationSnapshot(page);
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(400);
            rec.animReduced = await animationSnapshot(page);
          }
        } catch (e) { rec.status = 'error: ' + String(e.message).slice(0, 200); }
        all.push(rec); await ctx.close();
        process.stdout.write(`${id} ${view} ${vp} ${rec.status} axe=${rec.axe ? rec.axe.length : '-'}\n`);
      }
    }
  }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(all, null, 1));
  await browser.close();
})();
