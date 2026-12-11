import test from 'node:test';
import assert from 'node:assert/strict';
import {guidanceForState,checkDelayMs,isDueForCheck} from '../lib/printful/status-policy';

test('rejected, cancelled and held orders need staff; fulfilled stops checking',()=>{
  for(const s of ['failed','canceled','onhold'])assert.equal(guidanceForState(s).category,'needs_staff');
  assert.equal(guidanceForState('fulfilled').keepChecking,false);
  assert.equal(guidanceForState('failed').keepChecking,false);
  assert.equal(guidanceForState('onhold').keepChecking,true);
});
test('an unknown state is flagged for staff, never silently ignored',()=>{
  const g=guidanceForState('mystery');
  assert.equal(g.category,'needs_staff');assert.match(g.message,/mystery/);
});
test('back-off grows then caps at six hours',()=>{
  assert.equal(checkDelayMs(0),15*60000);
  assert.equal(checkDelayMs(3),120*60000);
  assert.equal(checkDelayMs(99),360*60000);
  assert.equal(checkDelayMs(-4),15*60000);
  assert.equal(checkDelayMs(NaN),15*60000);
});
test('due only when the state can still change and the delay has passed',()=>{
  const now=new Date('2026-12-11T12:00:00Z');
  assert.equal(isDueForCheck({state:'draft',checkedAt:null,unchangedChecks:0,now}),true);
  assert.equal(isDueForCheck({state:'inprocess',checkedAt:'2026-12-11T11:50:00Z',unchangedChecks:0,now}),false);
  assert.equal(isDueForCheck({state:'inprocess',checkedAt:'2026-12-11T11:40:00Z',unchangedChecks:0,now}),true);
  assert.equal(isDueForCheck({state:'fulfilled',checkedAt:null,unchangedChecks:0,now}),false);
  assert.equal(isDueForCheck({state:'canceled',checkedAt:null,unchangedChecks:0,now}),false);
});
