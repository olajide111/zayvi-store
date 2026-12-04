// Team Two a11y fixes: Fashion Showroom announces "added to bag" politely and Escape closes the bag
// back to the screen it was opened from (focus is then returned to the opening control in the browser).
import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import ShowroomDesktop from '../components/storefront-directions/generated/showroom-desktop';
import ShowroomMobile from '../components/storefront-directions/generated/showroom-mobile';

type Showroom={state:Record<string,unknown>;setState:(u:Record<string,unknown>)=>void;renderVals:()=>{addToBag:()=>void;count:number};closeBagOnEscape:(e:{key:string;preventDefault:()=>void})=>void};
const make=(C:unknown,screen:string)=>{const i=new (C as new(p:{screen:string})=>Showroom)({screen});i.setState=u=>{i.state={...i.state,...u};};return i;};

for(const [name,C] of [['desktop',ShowroomDesktop],['mobile',ShowroomMobile]] as const){
 test(`showroom ${name}: a polite status region is always present`,()=>{
  const html=renderToStaticMarkup(<C screen="product"/>);
  assert.match(html,/role="status" aria-live="polite"/);
  assert.match(renderToStaticMarkup(<C screen="bag"/>),/aria-label="Bag" tabindex="-1"/);
 });
 test(`showroom ${name}: adding announces the product and Escape returns to the product`,()=>{
  const i=make(C,'product');
  const before=i.renderVals().count;
  i.renderVals().addToBag();
  assert.equal(i.state.screen,'bag');
  assert.equal(i.state.status,`Wool Overcoat added to bag. ${before+1} items in your bag.`);
  let prevented=false;
  i.closeBagOnEscape({key:'Tab',preventDefault:()=>{prevented=true;}});
  assert.equal(i.state.screen,'bag');assert.equal(prevented,false);
  i.closeBagOnEscape({key:'Escape',preventDefault:()=>{prevented=true;}});
  assert.equal(i.state.screen,'product');assert.equal(prevented,true);
 });
}
