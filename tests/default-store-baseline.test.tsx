import React from 'react';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {DEFAULT_STORE_PILOT,DEFAULT_STORE_SAMPLE_PRODUCTS} from '../lib/default-store-pilot';
import {HAMMY_PILOT,HAMMY_SAMPLE_PRODUCTS} from '../lib/hammy-pilot';
import {DEFAULT_STORE_BAG_KEY,readDefaultStoreBag,addDefaultStoreLine,updateDefaultStoreVariant,bagKey} from '../lib/default-store-shopping';
import {HAMMY_BAG_KEY,readHammyBag} from '../lib/hammy-shopping';
import {defaultStoreHref} from '../lib/default-store-navigation';
import DefaultStoreShop from '../components/pilots/DefaultStoreShop';
import {adminGroups,customerPreview} from '../components/admin/admin-navigation';
import BestSellers from '../components/BestSellers';
import DefaultStorefrontHero from '../components/DefaultStorefrontHero';
import DefaultStorefrontCampaign from '../components/DefaultStorefrontCampaign';
import Storefront from '../components/Storefront';
import Header from '../components/Header';
import MarketSwitcher from '../components/MarketSwitcher';
import {selectStorefrontMarket,type StorefrontMarketSettings} from '../lib/storefront-market';
import type {StorefrontProduct} from '../lib/storefront-products';
import StoreThemePicker from '../components/themes/StoreThemePicker';
const product=DEFAULT_STORE_SAMPLE_PRODUCTS[0];
const line={productId:product.id,size:product.sizes[0],colour:product.colours[0],qty:1};

test('the connected storefront masthead leaves category filters to the collection', () => {
 const noop = () => {};
 const markup = renderToStaticMarkup(<Header defaultDesign
  market="NG" categories={['Travel', 'Home']} cartCount={1} scrolled={false}
  onCartOpen={noop} onSearch={noop} onShopAll={noop} onBestSellers={noop} onCategory={noop}/>);
 assert.match(markup, /aria-label="Basket, 1 item"/);
 assert.match(markup, /Shop all/);
 assert.doesNotMatch(markup, /Travel|>Home<|Shop departments/);
});
test('the Default Store shows the country control beside the bag and only offers enabled markets', () => {
 const settings: StorefrontMarketSettings = {enabledMarkets:['GB','NG'], defaultMarket:'GB', showSwitcher:true};
 const markup = renderToStaticMarkup(<Storefront marketCode="NG" marketSettings={settings} socialLinks={{}} defaultDesign/>);
 assert.match(markup, /Ship to Nigeria\. Change country/);
 assert.match(markup, /<button[^>]*value="GB"[^>]*name="market"/);
 assert.ok(markup.indexOf('Change country') < markup.indexOf('Basket, 0 items'));
 assert.doesNotMatch(markup, /<button[^>]*value="NG"[^>]*name="market"/);
 const single = renderToStaticMarkup(<MarketSwitcher market="NG" settings={{...settings, enabledMarkets:['NG'], defaultMarket:'NG'}} compact/>);
 assert.match(single, /Ships to Nigeria/);
 assert.doesNotMatch(single, /change-market/);
 assert.equal(selectStorefrontMarket(settings, 'NG', 'GB'), 'NG');
 assert.equal(selectStorefrontMarket(settings, undefined, 'NG'), 'NG');
 assert.equal(selectStorefrontMarket(settings, undefined, 'US'), 'GB');
});
test('Default Store is independently named and does not share product objects or basket identity with Hammy',()=>{
 assert.equal(DEFAULT_STORE_PILOT.name,'Default Store');assert.equal(DEFAULT_STORE_PILOT.version,1);
 assert.notEqual(DEFAULT_STORE_PILOT,HAMMY_PILOT);assert.notEqual(DEFAULT_STORE_PILOT.colours,HAMMY_PILOT.colours);
 assert.notEqual(DEFAULT_STORE_SAMPLE_PRODUCTS[0],HAMMY_SAMPLE_PRODUCTS[0]);assert.notEqual(product.images,HAMMY_SAMPLE_PRODUCTS[0].images);
 assert.notEqual(DEFAULT_STORE_BAG_KEY,HAMMY_BAG_KEY);
 assert(DEFAULT_STORE_SAMPLE_PRODUCTS.every(item=>!HAMMY_SAMPLE_PRODUCTS.some(hammy=>hammy.id===item.id)));
 const hammy={...line,productId:HAMMY_SAMPLE_PRODUCTS[0].id};
 assert.deepEqual(readDefaultStoreBag([hammy]),[]);assert.deepEqual(readHammyBag([line]),[]);
});
test('Default Store retains its own navigation and shopping flow',()=>{
 const home=renderToStaticMarkup(<DefaultStoreShop route={{view:'home'}}/>);
 assert.match(home,/DEFAULT STORE · VERSION 1/);assert.match(home,/START WITH YOUR DAY/);assert.match(home,/Everyday essentials/);assert.doesNotMatch(home,/\/pilots\/hammy|HAMMY/);
 const productHtml=renderToStaticMarkup(<DefaultStoreShop route={{view:'product',product:product.id}}/>);
 assert.match(productHtml,/Add to basket/);assert.match(productHtml,/Product image gallery/);
 const url=defaultStoreHref('product','Women',product.id,{query:'denim',size:'M'});assert.match(url,/\/pilots\/default\/preview\?/);assert.match(url,/q=denim/);
 const bag=addDefaultStoreLine([],line);const changed=updateDefaultStoreVariant(bag,bagKey(line),product.sizes[1],line.colour);assert.equal(changed[0].size,product.sizes[1]);assert.equal(bag[0].size,line.size);
});
test('the dashboard opens Default Store and both design routes exist independently',()=>{
 const entry=adminGroups.flatMap(group=>[...group.items]).find(item=>item.title==='Store Templates');
 assert.equal(entry?.href,'/admin/pilots/default');
 for(const name of ['default','hammy'])for(const suffix of ['','/demo','/preview'])assert(existsSync(`app/admin/pilots/${name}${suffix}/page.tsx`));
 for(const file of ['components/pilots/DefaultStoreShop.tsx','lib/default-store-pilot.ts','lib/default-store-navigation.ts','lib/default-store-shopping.ts']){
  assert.doesNotMatch(readFileSync(file,'utf8'),/from ['"][^'"]*hammy|require\(['"][^'"]*hammy/);
 }
 const workspace=readFileSync('components/admin/AdminWorkspace.tsx','utf8');assert.match(workspace,/\/pilots\/default\/preview/);assert.match(workspace,/\/pilots\/default\/demo/);
});

test('admin storefront shortcuts use the same customer Preview across desktop and mobile', () => {
 assert.equal(customerPreview.href, '/');
 for (const file of ['components/admin/AdminWorkspace.tsx','components/admin/AdminMobileNav.tsx','app/admin/themes/releases/page.tsx']) {
  const markup = readFileSync(file, 'utf8');
  assert.match(markup, /href=\{customerPreview\.href\}/);
  assert.match(markup, /\{customerPreview\.title\}/);
 }
});

test('sparse Default Store Preview fills open display slots without adding purchasable products', () => {
 const item: StorefrontProduct = {
  id: 'live-product', canonicalCode: 'LIVE-001', slug: 'catalogue-item', name: 'Catalogue item',
  image: '/test-product.webp', price: 5000, currency: 'NGN', marketCode: 'NG',
  category: 'Travel', emoji: '', desc: '', longDesc: '', features: [], colors: [], sizes: [],
  status: 'active', lifecycleStatus: 'active', publicationStatus: 'published', availabilityStatus: 'available',
 };
 const noop = () => {};
 const collection = (products: StorefrontProduct[], defaultDesign: boolean) =>
  renderToStaticMarkup(<BestSellers products={products} onView={noop} onAdd={noop} defaultDesign={defaultDesign} />);
 const sparse = collection([item], true);
 const samples = [...sparse.matchAll(/<article[^>]*data-preview-placeholder[^>]*>(.*?)<\/article>/g)];
 assert.equal(samples.length, 3);
 assert.equal((sparse.match(/Add to preview cart:/g) ?? []).length, 1);
 for (const [, sample] of samples) {
  assert.match(sample, /Sample display/);
  assert.doesNotMatch(sample, /<(a|button)\b|NGN|GBP|₦|£/);
 }
 const moreProducts = Array.from({length: 4}, (_, index) => ({...item, id: `live-product-${index}`}));
 assert.equal((collection(moreProducts.slice(0, 2), true).match(/data-preview-placeholder/g) ?? []).length, 2);
 assert.doesNotMatch(collection(moreProducts, true), /data-preview-placeholder/);
 assert.doesNotMatch(collection([item], false), /data-preview-placeholder/);
 assert.equal(collection([], true), '');

 const hero = renderToStaticMarkup(<DefaultStorefrontHero products={[item]} loading={false} onShopAll={noop} />);
 assert.doesNotMatch(hero, /data-preview-placeholder/);
 const mixedCategories = [item, {...item, id: 'second-product', category: 'Daily'}];
 const mixedHero = renderToStaticMarkup(<DefaultStorefrontHero products={mixedCategories} loading={false} onShopAll={noop} />);
 assert.match(mixedHero, /Shop the collection/);
 assert.doesNotMatch(mixedHero, /Shop by category|>Daily</);
 assert.doesNotMatch(renderToStaticMarkup(<DefaultStorefrontHero products={moreProducts} loading={false} onShopAll={noop} />), /data-preview-placeholder/);
});

test('store setup starts at Default Store and preserves a saved choice outside the recommended industry', () => {
 const profile = {name:'Zayvi',industry:'Food',otherIndustry:'',style:'Either' as const,themeId:''};
 const renderPicker = (themeId: string) => renderToStaticMarkup(
  <StoreThemePicker profile={{...profile,themeId}} disabled={false} onChange={()=>{}}/>
 );
 const starter = renderPicker('');
 assert.match(starter, /<option value="" selected="">Default Store/);
 assert.match(starter, /<optgroup label="Recommended for Food">/);
 assert.match(starter, /href="\/admin\/themes\?industry=Food"/);
 assert.match(starter, /href="\/admin\/pilots\/default\/demo"/);

 const saved = renderPicker('camden');
 assert.match(saved, /<option value="camden" selected="">Camden/);
 assert.match(saved, /href="\/admin\/themes\/camden\?from=setup"/);
});

test('the customer Default Store uses the blue campaign and dark footer while keeping market links', () => {
 const props = {marketCode:'NG' as const,marketSettings:{defaultMarket:'NG' as const,enabledMarkets:['NG' as const],showSwitcher:false},
  socialLinks:{facebook:'https://www.facebook.com/zayvi'}};
 const defaultShop = renderToStaticMarkup(<Storefront {...props} defaultDesign/>);
 assert.match(defaultShop, /Less standing still/);
 assert.match(defaultShop, /<button[^>]*class="storefrontAction"[^>]*aria-expanded="false"[^>]*aria-controls="catalogue-tools"[^>]*>.*?Search and sort<\/button>/);
 assert.match(defaultShop, /<div id="catalogue-tools" class="hidden">/);
 assert.match(defaultShop, /<footer class="footer"/);
 assert.match(defaultShop, /Returns Policy/);
 assert.match(defaultShop, /market=NG/);
 assert.match(defaultShop, /facebook.com\/zayvi/);
 assert.doesNotMatch(defaultShop, /Good questions/);
 const originalShop = renderToStaticMarkup(<Storefront {...props}/>);
 assert.match(originalShop, /Good questions/);
 assert.doesNotMatch(originalShop, /Less standing still/);

 const campaign = renderToStaticMarkup(<DefaultStorefrontCampaign
  product={{id:'actual-product',name:'Travel Bottle',image:'/travel.webp',marketCode:'NG'}} onShopAll={()=>{}}/>);
 assert.match(campaign, /\/product\/actual-product\?market=NG/);
 assert.match(campaign, /Travel Bottle/);
 assert.doesNotMatch(campaign, /Sportswear|Footwear/);
});
test('the Default Store basket explains why checkout is off and links the note to the disabled button',()=>{
 const source=readFileSync('components/pilots/DefaultStoreShop.tsx','utf8');
 assert.match(source,/Payment is not open yet, so nothing is charged and no order is placed from this demo\./);
 assert.match(source,/aria-describedby="default-store-checkout-note">Checkout not open yet</);
 assert.doesNotMatch(source,/Checkout unavailable in preview/);
});
test('Default Store keeps tap targets and placeholder contrast fixes',()=>{
 const css=readFileSync('components/pilots/default-store-shop.module.css','utf8');
 assert.match(css,/\.placeholder \{ color: #5b616d; \}/);
 assert.match(css,/\.header > a:nth-child\(2\) \{[^}]*min-height: 44px/);
 assert.match(css,/\.departments a \{ min-width: 32px/);
 assert.match(readFileSync('components/pilots/DefaultStoreShop.tsx','utf8'),/className=\{s\.back\} href=\{href\('collection'\)\}>Back to the collection/);
});
