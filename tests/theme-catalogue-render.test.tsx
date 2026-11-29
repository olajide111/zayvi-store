import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import test from 'node:test';
import assert from 'node:assert/strict';
import {ALL_STUDIO_THEMES} from '../lib/theme-registry';
import ThemedShop from '../components/themes/ThemedShop';
import Storefront from '../components/Storefront';
import {resolveReleasedTheme} from '../lib/released-theme';
test('every theme renders a catalogue loading state without substituting sample products',()=>{
 for(const theme of ALL_STUDIO_THEMES){
  const html=renderToStaticMarkup(<ThemedShop theme={theme} brand="Merchant" headline="" motion="off" font="sans" view="collection" source="store" palette="theme"/>);
  assert.match(html,/Loading your store/ ,theme.id);
  assert.doesNotMatch(html,/DEMO STORE · SAMPLE PRODUCTS/,theme.id);
  assert.match(html,/NO ORDERS OR PAYMENTS/,theme.id);
  assert.match(html,/Merchant/,theme.id);
 }
});

test('published themes show the store catalogue and shared cart without a studio bag', () => {
 const theme = ALL_STUDIO_THEMES.find(item => item.id === 'canvas')!;
 const release = resolveReleasedTheme({enabled:true,current:'released-canvas',design:{
  themeId:theme.id,draft:{brand:'Merchant',headline:'Published look',motion:'off',font:'sans',palette:'theme',
   colours:{canvas:'#ffffff',ink:'#171717',accent:'#171717'}},
 }});
 assert.ok(release);
 const storefront = renderToStaticMarkup(<Storefront marketCode="NG"
  marketSettings={{defaultMarket:'NG',enabledMarkets:['NG','GB'],showSwitcher:true}}
  socialLinks={{}} releasedDesign={release}/>);
 assert.match(storefront,/data-store-design="canvas"/);
 assert.match(storefront,/Shipping country/);
 assert.match(storefront,/Open shopping cart, 0 items/);
 assert.match(storefront,/Close cart/);
 assert.doesNotMatch(storefront,/NO ORDERS OR PAYMENTS|Open preview bag/);

 const product = {id:'real-item',name:'Catalogue item',currency:'NGN',price:5000,
  category:'Travel',description:'From the public catalogue',image:'/product.webp'};
 const themed = renderToStaticMarkup(<ThemedShop theme={theme} brand="Merchant" headline="Published look"
  motion="off" font="sans" view="collection" source="store" palette="theme" market="NG"
  shopping={{products:[product],loading:false,error:'',retry:()=>{},cartCount:2,
   openCart:()=>{},selectProduct:()=>{}}}/>);
 assert.match(themed,/Catalogue item/);
 assert.match(themed,/Open shopping cart, 2 items/);
 assert.match(themed,/Add to cart/);
 assert.doesNotMatch(themed,/Add to preview bag|NO ORDERS OR PAYMENTS|SAMPLE PRODUCTS/);
});
