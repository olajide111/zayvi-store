import test from 'node:test';
import assert from 'node:assert/strict';
import nextConfig from '../next.config';

test('every route gets the baseline security headers',async()=>{
  const rules=await nextConfig.headers!();
  assert.equal(rules.length,1);
  assert.equal(rules[0].source,'/:path*');
  const headers=Object.fromEntries(rules[0].headers.map(h=>[h.key,h.value]));
  assert.equal(headers['X-Content-Type-Options'],'nosniff');
  assert.equal(headers['X-Frame-Options'],'SAMEORIGIN');
  assert.equal(headers['Referrer-Policy'],'strict-origin-when-cross-origin');
  assert.match(headers['Permissions-Policy'],/camera=\(\)/);
  assert.match(headers['Strict-Transport-Security'],/^max-age=\d{7,}$/);
});

test('HSTS is not set for subdomains or preload by accident',async()=>{
  const rules=await nextConfig.headers!();
  const hsts=rules[0].headers.find(h=>h.key==='Strict-Transport-Security')!.value;
  assert.doesNotMatch(hsts,/includeSubDomains|preload/i);
});
