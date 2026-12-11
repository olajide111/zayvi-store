import test from 'node:test';
import assert from 'node:assert/strict';
import {HAMMY_CUSTOMER_CARE} from '../lib/hammy-customer-care';
import {hammyPolicyGaps,hammyPolicyValue} from '../lib/hammy-store-policy';

const full={operatorName:'Op Ltd',contactEmail:'help@example.test',contactReplyTime:'2 working days',ukDeliveryEstimate:'4 to 7 working days',ukDeliveryCharge:'£3.99',returnAddress:'1 Test Road'};
test('unset owner facts are listed as launch gaps and shown as to be confirmed',()=>{
  assert.equal(hammyPolicyGaps().length,6);
  assert.equal(hammyPolicyGaps(full).length,0);
  assert.match(hammyPolicyValue({...full,contactEmail:null},'contactEmail'),/to be confirmed/);
  assert.match(HAMMY_CUSTOMER_CARE.delivery.sections.map(x=>x.text).join(' '),/to be confirmed/);
});
test('care copy states real policy: UK only, 14-day cancellation, faulty items',()=>{
  const all=JSON.stringify(HAMMY_CUSTOMER_CARE);
  assert.match(all,/United Kingdom/);
  assert.match(all,/14 days/);
  assert.match(all,/damaged, misprinted/);
  assert.doesNotMatch(all,/preview cannot accept orders/i);
});

test('privacy and terms name the operator, partners and UK rights, and nothing is invented while facts are unset',()=>{
  const privacy=JSON.stringify(HAMMY_CUSTOMER_CARE.privacy),terms=JSON.stringify(HAMMY_CUSTOMER_CARE.terms);
  assert.match(privacy,/Square/);assert.match(privacy,/Printful/);assert.match(privacy,/Information Commissioner/);assert.match(privacy,/to be confirmed/);
  assert.match(terms,/United Kingdom/);assert.match(terms,/England and Wales/);assert.match(terms,/to be confirmed/);
  assert.doesNotMatch(privacy+terms,/design preview|demonstration/i);
});
