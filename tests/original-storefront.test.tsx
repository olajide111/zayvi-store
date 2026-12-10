import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import Hero from '../components/Hero';
import ProductCard from '../components/ProductCard';
import CategoryGrid from '../components/CategoryGrid';
import Newsletter from '../components/Newsletter';
import Header from '../components/Header';
import QuickView from '../components/QuickView';
import CartDrawer from '../components/CartDrawer';
import {DraftReceiptItems} from '../components/PreviewOrderReceipt';
import type {StorefrontProduct} from '../lib/storefront-products';
const p:StorefrontProduct={id:'one',name:'Handmade bowl',slug:'bowl',canonicalCode:'BOWL',image:'/bowl.jpg',price:25,currency:'GBP',marketCode:'GB',category:'Ceramics',emoji:'',desc:'',longDesc:'',features:[],colors:[],sizes:['Small','Large'],status:'active',lifecycleStatus:'active',publicationStatus:'published',availabilityStatus:'available'};
const noop=()=>{};
test('hero and categories use actual products and do not invent empty departments',()=>{
 const hero=renderToStaticMarkup(<Hero products={[p]} onShopAll={noop} onBestSellers={noop}/>);
 assert.match(hero,/handmade bowl/i);assert.match(hero,/href="[^"]*one/);assert.doesNotMatch(hero,/unsplash.com/);
 assert.doesNotMatch(renderToStaticMarkup(<Hero products={[]} onShopAll={noop} onBestSellers={noop}/>),/Featured:/);
 const cats=renderToStaticMarkup(<CategoryGrid products={[p]} onSelect={noop}/>);
 assert.match(cats,/Ceramics/);assert.match(cats,/1 product/);assert.doesNotMatch(cats,/Recovery/);
 assert.equal(renderToStaticMarkup(<CategoryGrid products={[]} onSelect={noop}/>),'');
});
test('variant products offer explicit options and quick view is always rendered',()=>{
 const card=renderToStaticMarkup(<ProductCard product={p} onView={noop} onAdd={noop}/>);
 assert.match(card,/Choose options/);assert.match(card,/Quick view/);assert.match(card,/£25.00/);
 assert.doesNotMatch(card,/Add to cart \+/);
});
test('help replaces inactive subscription and unsupported discount promises',()=>{
 const html=renderToStaticMarkup(<Newsletter market="NG"/>);
 assert.doesNotMatch(html,/<form|10%|type="email"/);assert.match(html,/market=NG/);assert.match(html,/Returns/);
});
test('navigation exposes the real categories rather than fixed example categories',()=>{
 const html=renderToStaticMarkup(<Header categories={['Ceramics']} market="GB" cartCount={0} onCartOpen={noop} onSearch={noop} onShopAll={noop} onBestSellers={noop} onCategory={noop} scrolled={false}/>);
 assert.match(html,/Ceramics/);assert.doesNotMatch(html,/Recovery|Best sellers/);
});

test('quick view is absent when closed and has named dialog controls when open',()=>{
 assert.equal(renderToStaticMarkup(<QuickView product={p} open={false} onClose={noop} onAdd={noop}/>),'');
 const html=renderToStaticMarkup(<QuickView product={p} open={true} onClose={noop} onAdd={noop}/>);
 assert.match(html,/role="dialog"/);assert.match(html,/aria-modal="true"/);assert.match(html,/aria-labelledby=/);assert.match(html,/Close quick view/);assert.match(html,/Increase quantity/);
});
test('closed cart is inert and hidden from assistive technology',()=>{
 const html=renderToStaticMarkup(<CartDrawer cart={[]} open={false} onClose={noop} onQty={noop} onRemove={noop} onCreateDraftOrder={async()=>{throw new Error('unused')}} verifiedSubtotal={null} pricingState="idle" onRetryPricing={noop} marketCode="GB"/>);
 assert.match(html,/aria-hidden="true"/);assert.match(html,/inert=""/);
});
test('saved draft item details distinguish variants and their quantities',()=>{
 const html=renderToStaticMarkup(<DraftReceiptItems items={[
   {id:'bottle',name:'Travel bottle',selectedColor:'Green',qty:1},
   {id:'bottle',name:'Travel bottle',selectedColor:'Blue',selectedSize:'Large',qty:2},
 ]}/>);
 assert.match(html,/aria-label="Items in this order"/);
 assert.equal((html.match(/Travel bottle/g)??[]).length,2);
 assert.match(html,/Green<\/p><\/div><p[^>]*>Qty 1<\/p>/);
 assert.match(html,/Blue · Large<\/p><\/div><p[^>]*>Qty 2<\/p>/);
});
test('a pricing failure offers a retry while keeping the basket visible',()=>{
 const cart=[{id:'one',name:'Handmade bowl',image:'/bowl.jpg',emoji:'',price:25,qty:1}];
 const html=renderToStaticMarkup(<CartDrawer cart={cart} open onClose={noop} onQty={noop} onRemove={noop} onCreateDraftOrder={async()=>{throw new Error('unused')}} verifiedSubtotal={null} pricingState="error" onRetryPricing={noop} marketCode="GB"/>);
 assert.match(html,/Handmade bowl/);
 assert.match(html,/type="button"[^>]*>Check prices again<\/button>/);
});

test('an unavailable basket variant is identified without clearing the other lines',()=>{
 const base={id:'bottle',name:'Travel bottle',image:'',emoji:'',price:1000,qty:1};
 const cart=[{...base,selectedColor:'Green'},{...base,selectedColor:'Blue'}];
 const html=renderToStaticMarkup(<CartDrawer cart={cart} open onClose={noop} onQty={noop} onRemove={noop} onCreateDraftOrder={async()=>{throw new Error('unused')}} verifiedSubtotal={null} pricingState="error" pricingIssue={{message:'A selected colour is not available for this product.',item:{id:'bottle',selectedColor:'Blue'}}} onRetryPricing={noop} marketCode="NG"/>);
 assert.match(html,/aria-label="Remove Travel bottle, Green"/);
 assert.match(html,/aria-label="Remove Travel bottle, Blue".*Remove this item to continue/);
 assert.equal((html.match(/role="alert"/g)??[]).length,1);
 assert.doesNotMatch(html,/Check prices again/);
});

test('basket prices appear only after verification',()=>{
 const cart=[{id:'one',name:'Handmade bowl',image:'/bowl.jpg',emoji:'',price:25,qty:1}];
 const view=(pricingState:'checking'|'error'|'verified',verifiedSubtotal:number|null)=>renderToStaticMarkup(
   <CartDrawer cart={cart} open onClose={noop} onQty={noop} onRemove={noop}
     onCreateDraftOrder={async()=>{throw new Error('unused')}} verifiedSubtotal={verifiedSubtotal}
     pricingState={pricingState} onRetryPricing={noop} marketCode="GB"/>,
 );
 for(const state of ['checking','error'] as const){
   const unverified=view(state,null);
   assert.match(unverified,/Handmade bowl/);
   assert.doesNotMatch(unverified,/£25.00/);
   assert.match(unverified,/<dt>Subtotal<\/dt><dd>—<\/dd>/);
 }
 const verified=view('verified',25);
 assert.match(verified,/<dt>Subtotal<\/dt><dd>£25.00<\/dd>/);
});

test('basket line totals round the unit price before multiplying',()=>{
 const cart=[{id:'one',name:'Handmade bowl',image:'/bowl.jpg',emoji:'',price:10.004,qty:3}];
 const html=renderToStaticMarkup(<CartDrawer cart={cart} open onClose={noop} onQty={noop} onRemove={noop}
   onCreateDraftOrder={async()=>{throw new Error('unused')}} verifiedSubtotal={30}
   pricingState="verified" onRetryPricing={noop} marketCode="GB"/>);
 assert.equal((html.match(/£30\.00/g)??[]).length,2);
 assert.doesNotMatch(html,/£30\.01/);
});
test('the Preview cart says plainly that payment is not open and a draft takes no payment',()=>{
 const html=renderToStaticMarkup(<CartDrawer cart={[]} open onClose={noop} onQty={noop} onRemove={noop} onCreateDraftOrder={async()=>{throw new Error('unused')}} verifiedSubtotal={null} pricingState="idle" onRetryPricing={noop} marketCode="GB"/>);
 assert.match(html,/Payment is not open yet\. Saving a draft order does not take payment\./);
});
