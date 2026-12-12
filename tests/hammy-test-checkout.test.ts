import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHammyTestOrder,hammyPrintfulOfferBodies,findPrintfulSupplier,HAMMY_PRINTFUL_UNIT_COST_GBP} from '../lib/hammy-test-checkout';
import {buildHammyCatalogueSeed} from '../lib/hammy-store-catalogue';
import {HAMMY_PRINT_PRODUCTS} from '../lib/hammy-pilot';
import {orderStoreForRequest} from '../lib/store-payment-scope';

const p=buildHammyCatalogueSeed().products[0];
const v=p.variants[0];
const base={productId:p.productId,colour:v.colour,size:v.size,quantity:2,customerName:'Test Staff',customerEmail:'Staff@Example.test',address:{line1:'1 Test Road',line2:'',city:'London',region:'',postcode:'sw1a 1aa'},shippingMinor:369,idempotencyKey:'hammy-test-0123456789abcdef'};

test('a valid test order is for Hammy, UK, with the catalogue price and a Hammy product id',()=>{
  const built=buildHammyTestOrder(base);assert.equal(built.ok,true);if(!built.ok)return;
  assert.equal(built.body.store,'hammy');assert.equal(built.body.marketCode,'GB');
  assert.equal((built.body.items as {id:string}[])[0].id,p.uuid);
  assert.equal(built.body.expectedSubtotalMinor,p.priceGbp*100*2);
  assert.equal(built.expectedTotalMinor,p.priceGbp*200+369);
  assert.equal((built.body.deliveryAddress as {postcode:string;countryCode:string}).postcode,'SW1A 1AA');
  assert.equal(built.body.customerEmail,'staff@example.test');
});
test('bad choices are refused before anything is saved',()=>{
  for(const bad of [{productId:'ola-product'},{colour:'Neon'},{size:'5XL'},{quantity:0},{quantity:4},{customerEmail:'nope'},{address:{...base.address,postcode:'12345'}},{address:{...base.address,line1:''}},{shippingMinor:-1}]){
    assert.equal(buildHammyTestOrder({...base,...bad}).ok,false,JSON.stringify(bad));
  }
});
test('the order is routed to Hammy only for staff, never for a shopper',()=>{
  assert.deepEqual(orderStoreForRequest({host:'preview.zayvi.store',requested:'hammy',isStaff:true,env:{}}),{ok:true,storeSlug:'hammy'});
  assert.equal(orderStoreForRequest({host:'preview.zayvi.store',requested:'hammy',isStaff:false,env:{}}).ok,false);
});
test('one Printful offer per Hammy product, in GBP, with a cost below the selling price',()=>{
  const offers=hammyPrintfulOfferBodies('11111111-1111-4111-8111-111111111111');
  assert.equal(offers.length,5);
  for(const o of offers){
    const product=HAMMY_PRINT_PRODUCTS.find(x=>x.id===o.supplierSku)!;
    assert.equal(o.currency,'GBP');assert.equal(o.productId,buildHammyCatalogueSeed().products.find(x=>x.productId===o.supplierSku)!.uuid);
    assert.ok(o.unitCost>0&&o.unitCost<product.price,o.supplierSku);
    assert.equal(o.unitCost,HAMMY_PRINTFUL_UNIT_COST_GBP[o.supplierSku]);
  }
});
test('the Printful supplier is found by code, then by name',()=>{
  assert.equal(findPrintfulSupplier([{id:'a',name:'Other'},{id:'b',supplierCode:'PRINTFUL'}])?.id,'b');
  assert.equal(findPrintfulSupplier([{id:'a',name:'Printful UK'}])?.id,'a');
  assert.equal(findPrintfulSupplier([{id:'a',name:'CJ'}]),undefined);
});

import {HAMMY_CANDIDATES,candidateBySku} from '../lib/hammy-candidates';
import {HAMMY_VARIANT_MAP} from '../lib/hammy-fulfilment-map';
test('candidate variants are held, kept out of the sellable map and unique',()=>{
  assert.equal(HAMMY_CANDIDATES.length,6);
  assert.equal(new Set(HAMMY_CANDIDATES.map(c=>c.sku)).size,6);
  for(const c of HAMMY_CANDIDATES){
    assert.equal(c.status,'held');assert.equal(c.markets.NG,'off');
    assert.equal(HAMMY_VARIANT_MAP.some(v=>(v.sku===c.sku||v.printfulVariantId===c.printfulVariantId)&&v.status==='sellable'),false);
    assert.equal(candidateBySku(c.sku),c);
  }
});
