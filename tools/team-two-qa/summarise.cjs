#!/usr/bin/env node
/** Merge results.json files from one or more a11y-qa.cjs runs and print markdown tables.
 *  Usage: node summarise.cjs <dir-with-results.json> [<more dirs>...] */
const fs = require('fs'), path = require('path');
const all = process.argv.slice(2).flatMap(d => JSON.parse(fs.readFileSync(path.join(d, 'results.json'), 'utf8')));
const rows = [...new Map(all.map(r => [r.theme + '|' + r.view + '|' + r.viewport, r])).values()]; // de-duplicate repeated runs
const themes = [...new Set(rows.map(r => r.theme))];
const mark = b => (b ? 'PASS' : 'FAIL');
const out = [];
out.push('| Theme | Screens checked | axe WCAG 2.2 AA | No sideways scroll (phone) | Tap targets 24px | Keyboard + focus ring | Reduced motion |');
out.push('|---|---|---|---|---|---|---|');
const defects = {};
for (const t of themes) {
  const r = rows.filter(x => x.theme === t), ok = r.filter(x => x.status === 'ok');
  if (!ok.length) { out.push(`| ${t} | 0 of ${r.length} | not reachable | - | - | - | - |`); continue; }
  const axeBad = ok.filter(x => x.axe && x.axe.length), ids = [...new Set(axeBad.flatMap(x => x.axe.map(a => a.id)))];
  const hs = ok.filter(x => x.viewport === 'phone' && x.hScroll > 0).map(x => `${x.view}(+${x.hScroll}px)`);
  const small = ok.filter(x => x.smallTargets && x.smallTargets.length);
  const smallMax = Math.max(0, ...ok.map(x => (x.smallTargets || []).length));
  const kb = ok.filter(x => x.keyboard), kbBad = kb.filter(x => x.keyboard.noIndicator.length || x.keyboard.reached < 0.9 * x.keyboard.totalInteractive);
  const rm = ok.filter(x => x.animReduced), rmBad = rm.filter(x => x.animReduced.length), nm = rm.filter(x => x.animNormal.length);
  out.push(`| ${t} | ${new Set(ok.map(x => x.view)).size} of 4 views x 3 sizes | ${mark(!axeBad.length)}${ids.length ? ' (' + ids.join(', ') + ')' : ''} | ${mark(!hs.length)}${hs.length ? ' ' + hs.join(', ') : ''} | ${mark(!small.length)}${small.length ? ' (up to ' + smallMax + ' small)' : ''} | ${mark(!kbBad.length)}${kbBad.length ? ' (' + kbBad.map(x => x.view).join(',') + ')' : ''} | ${mark(!rmBad.length)}${nm.length ? ' (idle motion on in ' + nm.length + ' views)' : ''} |`);
}
console.log(out.join('\n'));
