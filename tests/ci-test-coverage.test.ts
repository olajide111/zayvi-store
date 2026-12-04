import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';

// Guard: every tests/*.test.ts and tests/*.test.tsx file must be run by CI, so a new test can never be
// written and then silently never executed. CI runs only the files listed in the two scripts below.
//
// If a test genuinely cannot run in CI (for example it needs a live database or the network), add it to
// EXCLUDED with a plain-language reason. Anything not registered in a script and not listed here fails this test.
const SCRIPTS=['scripts/test-store-access.mjs','scripts/test-storefront.mjs'];
const EXCLUDED:Record<string,string>={
  // 'tests/example-live-database.test.ts': 'Needs a live Postgres database, which CI does not have.',
};

test('every tests/*.test.ts(x) file is registered in a CI script or explicitly excluded with a reason',()=>{
  const scriptText=SCRIPTS.map(file=>readFileSync(file,'utf8')).join('\n');
  const registered=new Set([...scriptText.matchAll(/'(tests\/[^']+\.test\.tsx?)'/g)].map(match=>match[1]));
  const onDisk=readdirSync('tests').filter(name=>/\.test\.tsx?$/.test(name)).map(name=>`tests/${name}`);
  const unregistered=onDisk.filter(file=>!registered.has(file)&&!(file in EXCLUDED));
  assert.deepEqual(unregistered,[],`These test files are never run by CI. Register them in ${SCRIPTS.join(' or ')} (end of the entryPoints list), or add them to EXCLUDED in tests/ci-test-coverage.test.ts with a reason:\n${unregistered.join('\n')}`);
  const missing=[...registered].filter(file=>!onDisk.includes(file));
  assert.deepEqual(missing,[],`Scripts list test files that do not exist:\n${missing.join('\n')}`);
  for(const [file,reason] of Object.entries(EXCLUDED)){
    assert.ok(onDisk.includes(file),`EXCLUDED lists ${file}, which no longer exists; remove it`);
    assert.ok(!registered.has(file),`${file} is both registered and excluded; pick one`);
    assert.ok(reason.trim().length>10,`EXCLUDED entry ${file} needs a real reason`);
  }
});
