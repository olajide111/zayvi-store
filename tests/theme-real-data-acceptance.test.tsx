import { flexibleStorefrontTheme } from "../lib/merchant-storefront-design";
import { defaultStorefrontComposition, parseStorefrontComposition, parseStorefrontDesignOptions, themeCompositions } from "../lib/storefront-composition";
import { THEME_FONTS, themePalettes, validateAppearance } from "../lib/theme-appearance";
import { merchantThemeBuyerTrialHref, merchantThemeEditorHref, resolveMerchantStorefrontDesign } from "../lib/merchant-storefront-design";
/**
 * Real-data acceptance suite for every storefront theme.
 *
 * Every theme in ALL_STUDIO_THEMES is server-rendered through the same
 * component the live storefront uses (ThemedShop with a `shopping` prop) and
 * fed real-shaped merchant data from tests/fixtures/theme-acceptance.
 * See docs/team-two/theme-acceptance.md for the plain-language version.
 *
 * Themes that do not yet pass are listed in KNOWN_FAILURES with the reason (empty today).
 * They are NOT skipped: each listed check must still fail, so the day a theme
 * is fixed this suite goes red until its entry is removed. That keeps CI green
 * while keeping the debt visible and honest.
 */
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import test from 'node:test';
import assert from 'node:assert/strict';
import {ALL_STUDIO_THEMES,type StudioTheme} from '../lib/theme-registry';
import {parseMerchantPreviewCopy} from '../lib/merchant-preview-content';
import ThemedShop from '../components/themes/ThemedShop';
import {MerchantStory,MerchantSocial} from '../components/themes/ThemeMerchantContent';
import {themeCatalogue,formatThemePrice} from '../lib/theme-catalogue';
import PremiumExperience from '../components/themes/PremiumExperience';
import AfricanShopExperience from '../components/themes/AfricanShopExperience';
import ProductPhotoPlaceholder,{productInitials} from '../components/themes/ProductPhotoPlaceholder';
import {
  apiPayload,rawRows,merchantContent,merchantNavigation,
  BRAND,HEADLINE,NOT_PUBLISHED_NAMES,LONG_TITLE,ESCAPE_TITLE,type FixtureMarket,type Scenario,
} from './fixtures/theme-acceptance/merchant-data';

type View='home'|'collection'|'product';
const VIEWS:View[]=['home','collection','product'];
const esc=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#x27;');

function render(theme:StudioTheme,market:FixtureMarket,scenario:Scenario,view:View){
  const products=themeCatalogue(apiPayload(market,scenario));
  return renderToStaticMarkup(<ThemedShop theme={theme} brand={BRAND} headline={HEADLINE} motion="off" font="sans" view={view}
    source="store" palette="theme" market={market}
    shopping={{products,loading:false,error:'',retry:()=>{},cartCount:0,openCart:()=>{},selectProduct:()=>{}}}/>);
}
const pages=(theme:StudioTheme,market:FixtureMarket,scenario:Scenario)=>VIEWS.map(view=>({view,html:render(theme,market,scenario,view)}));

// ---- Rules ---------------------------------------------------------------
/** Text and photos that only exist in the theme studio demo, never on a real store. */
const DEMO_MARKERS:Array<[string,RegExp]>=[
  ['demo ribbon','DEMO STORE|SAMPLE PRODUCTS|NO ORDERS OR PAYMENTS|STORE CATALOGUE'],
  ['preview bag wording','preview bag|Add to preview'],
  ['demonstration wording','[Dd]emonstration|ILLUSTRATED ATTIRE CONCEPT|[Ee]xample (story|chapters)|sample (story|editorial|garment|bottle)|Design preview'],
  ['stock demo photos','images\\.unsplash\\.com|/demo-photos/|/models/showroom'],
  ['placeholder copy meant for the merchant','belongs here|Replace these words|before publishing|Make this space your own|design examples?|Marker positions'],
].map(([name,pattern])=>[name,new RegExp(pattern)] as [string,RegExp]);

/** Claims a store must never invent: reviews, popularity, scarcity, stock levels, delivery promises. */
const FABRICATED_CLAIMS=/(\d[\d,.]*\s*(reviews?|ratings?|sold|bought|customers)\b)|★|⭐|\b(best[- ]?sellers?|top[- ]rated|trending|most popular|selling fast|few left|only \d+ left|low stock|in stock|limited (stock|edition|time)|hurry|free delivery|free shipping|next[- ]day|same[- ]day|delivered (in|by)|arrives (in|by)|money[- ]back|\d+ ?% off)\b/i;

/** An empty alt is fine for a photo inside a button or link that already has a name (aria-label or visible text). */
function insideNamedControl(html:string,index:number):boolean{
  const before=html.slice(0,index);
  for(const [open,close] of [['<button','</button>'],['<a ','</a>']] as const){
    const start=before.lastIndexOf(open);
    if(start>=0&&before.lastIndexOf(close)<start){
      const end=html.indexOf(close,index);const control=html.slice(start,end<0?undefined:end);
      if(/^<[a-z]+\b[^>]*aria-label="[^"]+"/.test(control)||control.replace(/<[^>]+>/g,'').trim())return true;
    }
  }
  return false;
}
function altProblems(html:string):string[]{
  const problems:string[]=[];
  for(const match of html.matchAll(/<img\b[^>]*>/g)){
    const tag=match[0];const alt=/\balt="([^"]*)"/.exec(tag);
    if(!alt)problems.push(`image without an alt attribute: ${tag.slice(0,80)}`);
    else if(alt[1]===''&&/https:\/\/images\.example-merchant\.test|\/uploads\//.test(tag)&&!insideNamedControl(html,match.index!))problems.push(`product photo with empty alt text and no label: ${tag.slice(0,80)}`);
  }
  for(const tag of html.match(/<[a-z]+\b[^>]*role="img"[^>]*>/g)||[])if(!/aria-label="[^"]+"/.test(tag))problems.push(`role="img" without a label: ${tag.slice(0,80)}`);
  return problems;
}
const count=(html:string,pattern:RegExp)=>(html.match(pattern)||[]).length;

type Check={id:string;title:string;run:(theme:StudioTheme)=>string[]};
const names=(market:FixtureMarket)=>themeCatalogue(apiPayload(market,'full')).map(p=>p.name);
const money=(market:FixtureMarket,price:number)=>new Intl.NumberFormat(market==='NG'?'en-NG':'en-GB',{style:'currency',currency:market==='NG'?'NGN':'GBP'}).format(price);

const CHECKS:Check[]=[
  {id:'renders',title:'renders the full, empty and one-product catalogue in both markets without throwing',run(theme){
    const out:string[]=[];
    for(const market of ['GB','NG'] as const)for(const scenario of ['full','empty','one-product'] as const)for(const view of VIEWS){
      try{const html=render(theme,market,scenario,view);if(html.length<500)out.push(`${market}/${scenario}/${view}: almost empty page`);}
      catch(error){out.push(`${market}/${scenario}/${view}: threw ${(error as Error).message}`);}
    }
    return out;
  }},
  {id:'product-names',title:'shows every published product name (escaped, long titles intact) and hides unpublished ones',run(theme){
    const out:string[]=[];
    for(const market of ['GB','NG'] as const){
      const html=render(theme,market,'full','collection');
      for(const name of names(market))if(!html.includes(esc(name)))out.push(`${market}: missing product name "${name.slice(0,40)}"`);
      for(const name of NOT_PUBLISHED_NAMES)if(html.includes(esc(name)))out.push(`${market}: shows unpublished product "${name}"`);
    }
    return out;
  }},
  {id:'currency',title:'shows each market\'s own price in its own currency and never the other one',run(theme){
    const out:string[]=[];
    for(const market of ['GB','NG'] as const){
      const first=themeCatalogue(apiPayload(market,'full'))[0];
      const wrong=market==='GB'?/₦|NGN/:/£|GBP|NGN/;
      for(const {view,html} of pages(theme,market,'full')){
        if(view==='product'&&!html.includes(esc(money(market,first.price))))out.push(`${market}/${view}: price ${money(market,first.price)} not shown`);
        if(wrong.test(html))out.push(`${market}/${view}: shows the other market's currency symbol`);
      }
      const collection=render(theme,market,'full','collection');
      if(!collection.includes(esc(money(market,first.price))))out.push(`${market}/collection: price ${money(market,first.price)} not shown in the market's format`);
    }
    return out;
  }},
  {id:'no-demo',title:'contains no demo-only wording or stock photos on real catalogue data',run(theme){
    const out:string[]=[];
    for(const scenario of ['full','empty','one-product'] as const)for(const {view,html} of pages(theme,'GB',scenario))
      for(const [label,pattern] of DEMO_MARKERS){const hit=pattern.exec(html);if(hit)out.push(`${scenario}/${view}: ${label} ("${hit[0]}")`);}
    return out;
  }},
  {id:'no-invented-claims',title:'shows no invented reviews, popularity, scarcity, stock or delivery claims',run(theme){
    const out:string[]=[];
    for(const scenario of ['full','empty','one-product'] as const)for(const {view,html} of pages(theme,'GB',scenario)){
      const text=html.replace(/<[^>]+>/g,' ');const hit=FABRICATED_CLAIMS.exec(text);
      if(hit)out.push(`${scenario}/${view}: "${hit[0]}"`);
    }
    return out;
  }},
  {id:'landmarks',title:'has exactly one main, a header, a labelled navigation and a footer',run(theme){
    const out:string[]=[];
    for(const {view,html} of pages(theme,'GB','full')){
      const main=count(html,/<main\b/g);if(main!==1)out.push(`${view}: ${main} main landmarks (expected 1)`);
      if(count(html,/<header\b/g)<1)out.push(`${view}: no header`);
      if(count(html,/<footer\b/g)!==1)out.push(`${view}: ${count(html,/<footer\b/g)} footers (expected 1)`);
      const navs=html.match(/<nav\b[^>]*>/g)||[];
      if(!navs.length)out.push(`${view}: no navigation`);
      for(const nav of navs)if(!/aria-label="[^"]+"/.test(nav))out.push(`${view}: navigation without a label`);
    }
    return out;
  }},
  {id:'alt-text',title:'gives every image alt text',run(theme){
    const out:string[]=[];
    for(const scenario of ['full','one-product','photo-missing-first'] as const)for(const {view,html} of pages(theme,'GB',scenario))for(const p of altProblems(html))out.push(`${scenario}/${view}: ${p}`);
    return out;
  }},
  {id:'missing-image',title:'handles a product with no photo without a broken image',run(theme){
    const out:string[]=[];
    for(const {view,html} of [...pages(theme,'GB','full'),...pages(theme,'GB','photo-missing-first')]){
      if(/<img\b[^>]*\bsrc=""/.test(html))out.push(`${view}: an image tag has an empty src`);
      if(/<img\b(?![^>]*\bsrc=)/.test(html))out.push(`${view}: an image tag has no src`);
    }
    return out;
  }},
  {id:'empty-state',title:'says so plainly when there are no products',run(theme){
    const html=render(theme,'GB','empty','home')+render(theme,'GB','empty','collection');
    return /no (publicly available )?products|collection starts|add products|no products/i.test(html)?[]:['no empty-catalogue message on home or collection'];
  }},
  {id:'merchant-content',title:'has a footer slot for the merchant\'s social links (filled in by the browser)',run(theme){
    const out:string[]=[];
    const home=render(theme,'GB','full','home');
    if(!/social profiles|Follow us/.test(home))out.push('footer has no social-profiles slot');
    return out;
  }},
];

// ---- Known failures (the visible debt) -------------------------------------
// theme id -> check id -> why. Every entry is asserted to STILL fail.
// Remove an entry as soon as its theme is fixed; add one (with its reason) if a theme regresses
// and cannot be fixed straight away.
// Empty since docs/team-two/theme-fixes.md: the shared <main>, the shared price formatter,
// the no-photo placeholder and hiding builder text fixed every theme listed here before.
const KNOWN_FAILURES:Record<string,Record<string,string>>={};

// ---- Run ---------------------------------------------------------------------
const results=new Map<string,Map<string,string[]>>();
for(const theme of ALL_STUDIO_THEMES){const row=new Map<string,string[]>();for(const check of CHECKS)row.set(check.id,check.run(theme));results.set(theme.id,row);}
if(process.env.ACCEPTANCE_DUMP){
  const dump:Record<string,Record<string,string[]>>={};
  for(const [id,row] of results){dump[id]={};for(const [check,problems] of row)if(problems.length)dump[id][check]=problems;}
  console.log('ACCEPTANCE_DUMP'+JSON.stringify(dump));
}

test('the suite covers every theme in the registry',()=>{
  assert.ok(ALL_STUDIO_THEMES.length>=30,`expected at least 30 themes, found ${ALL_STUDIO_THEMES.length}`);
  assert.equal(new Set(ALL_STUDIO_THEMES.map(t=>t.id)).size,ALL_STUDIO_THEMES.length,'theme ids must be unique');
  for(const id of Object.keys(KNOWN_FAILURES))assert.ok(ALL_STUDIO_THEMES.some(t=>t.id===id),`known failure for unknown theme ${id}`);
});

for(const theme of ALL_STUDIO_THEMES){
  for(const check of CHECKS){
    const problems=results.get(theme.id)!.get(check.id)!;
    const known=KNOWN_FAILURES[theme.id]?.[check.id];
    if(known){
      test(`TODO known failure [${theme.id}] ${check.title}: ${known}`,()=>{
        assert.ok(problems.length>0,`${theme.id} now passes "${check.id}". Remove it from KNOWN_FAILURES.`);
      });
    }else{
      test(`[${theme.id}] ${check.title}`,()=>{assert.deepEqual(problems.slice(0,5),[],`${theme.id} fails "${check.id}"`);});
    }
  }
}

// ---- Shared pieces and fixture sanity ---------------------------------------
test('fixture: really covers variants, a missing image, long and awkward titles, sold-out and draft rows',()=>{
  const rows=rawRows('GB');
  assert.ok(rows.some(r=>r.sizes.length&&r.colors.length),'needs variants');
  assert.ok(rows.some(r=>!r.image),'needs a product without an image');
  assert.ok(rows.some(r=>r.name===LONG_TITLE&&r.name.length>100));
  assert.ok(rows.some(r=>r.name===ESCAPE_TITLE));
  assert.ok(rows.some(r=>r.availabilityStatus!=='available'));
  assert.ok(rows.some(r=>r.status!=='active'));
  assert.equal(apiPayload('GB','empty').products.length,0);
  assert.equal(apiPayload('GB','one-product').products.length,1);
  assert.equal(apiPayload('NG','full').currency,'NGN');
  assert.notDeepEqual(apiPayload('GB','full').products.map(p=>p.price),apiPayload('NG','full').products.map(p=>p.price),'markets keep their own prices');
});

test('merchant story and social links render from published content (shared by every theme)',()=>{
  const content=merchantContent('GB');
  const story=renderToStaticMarkup(<MerchantStory content={content}/>);
  assert.match(story,/Our story/);assert.match(story,/small London studio/);
  const social=renderToStaticMarkup(<MerchantSocial content={content}/>);
  assert.match(social,/instagram\.com\/ayoandsade/);assert.match(social,/aria-label="Instagram \(opens in a new tab\)"/);
  assert.match(renderToStaticMarkup(<MerchantSocial content={{...content,social:{status:'unavailable',links:{}}}}/>),/temporarily unavailable/);
});

test('KNOWN GAP (all themes): merchant navigation cannot be passed to a theme',()=>{
  // ThemedShop only accepts brand, headline, products and design options, and its navigation is fixed
  // ("Shop collection", "Our story"). Published navigation links therefore never appear.
  const html=render(ALL_STUDIO_THEMES[0],'GB','full','home');
  assert.ok(merchantNavigation.length>0);
  for(const link of merchantNavigation)assert.ok(!html.includes(link.label),`"${link.label}" now appears: the gap is closed, convert this test into a real assertion`);
});

test('the theme catalogue itself hides sold-out and draft rows, even if the API filter is bypassed',()=>{
  const unfiltered={source:'postgresql',market:'GB',currency:'GBP',total:0,products:rawRows('GB')};
  const shown=themeCatalogue(unfiltered);
  for(const name of NOT_PUBLISHED_NAMES)assert.ok(!shown.some(p=>p.name===name),`"${name}" must not reach a theme`);
  assert.ok(shown.length>0&&shown.every(p=>p.availability==='available'),'availability is passed through to the theme');
});

test('one shared price format: Naira as ₦ and pounds as £, without changing the amount',()=>{
  assert.equal(formatThemePrice(42500,'NGN'),'₦42,500.00');
  assert.equal(formatThemePrice(42,'GBP'),'£42.00');
});

test('a page that already has its own <main> can embed a theme without a second one',()=>{
  const html=renderToStaticMarkup(<ThemedShop theme={ALL_STUDIO_THEMES[0]} brand={BRAND} headline={HEADLINE} motion="off" font="sans" view="home"
    source="demo" palette="theme" mainLandmark={false}/>);
  assert.equal(count(html,/<main\b/g),0);
});

test('builder text is replaced by the merchant\'s published story, or hidden when there is none',()=>{
  const products=themeCatalogue(apiPayload('GB','full'));
  const story={title:'Our story',body:'We are two sisters making clothes and body care in a small London studio.'};
  const terra=renderToStaticMarkup(<PremiumExperience id="terra" products={products} demo={false} story={story} onOpen={()=>{}}/>);
  assert.match(terra,/small London studio/);assert.doesNotMatch(terra,/before publishing|design examples?/);
  assert.equal(renderToStaticMarkup(<PremiumExperience id="terra" products={products} demo={false} onOpen={()=>{}}/>),'');
  const adire=renderToStaticMarkup(<AfricanShopExperience id="adire" products={products} headline="" demo={false} story={story} onOpen={()=>{}} onAdd={()=>{}} onBrowse={()=>{}}/>);
  assert.match(adire,/small London studio/);assert.doesNotMatch(adire,/Make this space your own|belongs here/);
});

test('a product with no photo gets a labelled placeholder with initials, not an image',()=>{
  const html=renderToStaticMarkup(<ProductPhotoPlaceholder name="Ọ̀yọ́ wrap dress"/>);
  assert.match(html,/role="img" aria-label="Ọ̀yọ́ wrap dress: no photo available"/);
  assert.match(html,/No photo/);assert.doesNotMatch(html,/<img/);
  assert.equal(productInitials('Ayo & Sade tote'),'AS');
});

test("private catalogue theme trials show only supplied merchant products", () => {
  const theme = ALL_STUDIO_THEMES.find(item => item.id === "everyday-edit");
  assert.ok(theme);
  const render = (sampleProducts: Parameters<typeof ThemedShop>[0]["sampleProducts"]) => renderToStaticMarkup(
    <ThemedShop theme={theme} brand="Ola" headline="" view="collection" source="merchant" palette="theme"
      font="theme" motion="off" sampleProducts={sampleProducts} market="GB" />
  );
  const product = { id: "ola-product", name: "Ola’s travel pouch", category: "Travel", price: 22,
    currency: "GBP", description: "An item from the merchant draft catalogue.", image: "" };
  const markup = render([product]);
  assert.match(markup, /PRIVATE MERCHANT CATALOGUE/);
  assert.match(markup, /Ola’s travel pouch/);
  assert.match(markup, /Add to preview bag/);
  assert.doesNotMatch(markup, /Add to cart|SAMPLE PRODUCTS/);
  assert.match(render([]), /No products match this selection/);
});


test('merchant storefront drafts can save every free theme and reject preview-only themes', () => {
  for (const theme of ALL_STUDIO_THEMES) {
    const design = { themeId: theme.id, palette: 'signature', font: 'theme' };
    const copy = parseMerchantPreviewCopy({ headline: 'Ola', intro: 'Browse the collection.', design });
    if (theme.premium || theme.reviewOnly) {
      assert.equal(copy, null, theme.id);
    } else {
      assert.deepEqual(copy?.design, design, theme.id);
    }
  }
});

test("the Adire buyer preview uses the shared shop with merchant content and a test bag", () => {
  const theme = ALL_STUDIO_THEMES.find(item => item.id === "adire");
  assert.ok(theme);
  const html = renderToStaticMarkup(
    <ThemedShop theme={theme} brand="Ola" headline="Ola’s collection" view="home" source="merchant" palette="theme"
      font="theme" motion="off" market="NG"
      merchantPreview={{ intro: "From our own catalogue.", marketSelector: <span>Nigeria</span>, menu: [] }}
      shopping={{
        products: [{ id: "ola-item", name: "Ola’s headwrap", category: "Accessories", price: 25000, currency: "NGN", description: "", image: "" }],
        loading: false, error: "", retry() {}, cartCount: 0, openCart() {}, selectProduct() {},
      }} />
  );
  assert.match(html, /data-theme="adire"/);
  assert.match(html, /data-adire-editorial/);
  assert.match(html, /THE ATTIRE HOUSE/);
  assert.match(html, /CLOTH \/ SILHOUETTE \/ OCCASION/);
  assert.match(html, /For the gathering\.<br\/><em>For the everyday\./);
  assert.match(html, /Tradition has<br\/><em>room to move\./);
  assert.match(html, /From our own catalogue/);
  assert.match(html, /Ola’s headwrap/);
  assert.match(html, /Add to bag/);
  assert.match(html, /₦25,000/);
  assert.doesNotMatch(html, /Agbada Set|ILLUSTRATED ATTIRE CONCEPT|DEMO STORE/);
});

test("every theme supports the available colour and font choices on the merchant buyer surface", () => {
  for (const theme of ALL_STUDIO_THEMES) {
    for (const palette of themePalettes(theme)) {
      for (const font of THEME_FONTS) {
        const label = `${theme.id}/${palette.id}/${font.id}`;
        const appearance = validateAppearance({ palette: palette.id, font: font.id }, theme);
        const html = renderToStaticMarkup(<ThemedShop theme={{ ...theme, ...appearance.colours }} brand="Ola"
          headline={HEADLINE} view="collection" source="merchant" palette="theme" font={font.id} motion="off" market="NG"
          merchantPreview={{
            marketSelector: <button>Change country</button>,
            collectionName: "Occasionwear",
            homeHref: "/store",
            browseHref: "/store?shop=collections",
            menu: [{ anchor: "merchant-about", label: "About Ola" }],
            content: <section id="merchant-about">Ola’s story</section>,
          }}
          shopping={{
            products: themeCatalogue(apiPayload("NG", "one-product")), loading: false, error: "",
            retry() {}, cartCount: 0, openCart() {}, selectProduct() {},
          }} />);
        assert.match(html, /Occasionwear/, label);
        assert.match(html, /About Ola/, label);
        assert.match(html, /Change country/, label);
        assert.match(html, /Add to bag/, label);
        assert.match(html, /₦/, label);
        assert.doesNotMatch(html, /SAMPLE PRODUCTS|£/, label);
        assert.ok(html.includes(`--canvas:${appearance.colours.canvas}`), label);
        const design = resolveMerchantStorefrontDesign({ themeId: theme.id, palette: palette.id, font: font.id });
        if (theme.premium || theme.reviewOnly) {
          assert.equal(design, null, label);
        } else {
          assert.ok(design, label);
          const expected = { theme: theme.id, palette: palette.id, font: font.id };
          const trial = new URL(merchantThemeBuyerTrialHref(design.design, "NG"), "https://preview.zayvi.store");
          const editor = new URL(merchantThemeEditorHref(design.design), "https://preview.zayvi.store");
          assert.deepEqual(Object.fromEntries(trial.searchParams), { market: "NG", view: "draft", ...expected }, label);
          assert.deepEqual(Object.fromEntries(editor.searchParams), expected, label);
        }
      }
    }
  }
});

test("all 33 templates have a distinct composition and Flexible is a separate choice", () => {
  const profiles = new Set<string>();
  for (const theme of ALL_STUDIO_THEMES) {
    const profile = themeCompositions[theme.id];
    assert.ok(profile, theme.id);
    const parsed = parseStorefrontComposition(profile);
    assert.deepEqual(parsed, profile, theme.id);
    assert.ok(!profiles.has(JSON.stringify(parsed)), `Repeated composition: ${theme.id}`);
    profiles.add(JSON.stringify(parsed));
  }
  assert.equal(ALL_STUDIO_THEMES.length, 33);
  assert.ok(!ALL_STUDIO_THEMES.some(theme => theme.id === flexibleStorefrontTheme.id));
});

test("Flexible saves validated brand colours and reorders the real merchant homepage", () => {
  const gallery = themeCatalogue(apiPayload("NG", "full"));
  const layout = {
    ...defaultStorefrontComposition,
    sections: ["products", "information", "hero"],
    hero: "editorial", products: "list", photos: "landscape", width: "contained",
    featuredProductId: "8947d8b8-b274-49d5-95a2-d4486cb5b1c1",
  } as const;
  const design = { themeId: "flexible", palette: "custom", font: "serif", composition: layout,
    colours: { canvas: "#ffffff", ink: "#262026", accent: "#603a8b" } };
  const copy = parseMerchantPreviewCopy({ headline: "Ola Design House", intro: "West African style, made our way.", design });
  assert.deepEqual(copy?.design, design);
  const selected = resolveMerchantStorefrontDesign(copy?.design);
  assert.ok(selected?.design.composition);
  assert.deepEqual(resolveMerchantStorefrontDesign({ ...copy?.design,
    ...parseStorefrontDesignOptions(new URL(merchantThemeEditorHref(selected.design), "https://preview.zayvi.store").searchParams.get("options")),
  })?.design, design);
  assert.equal(resolveMerchantStorefrontDesign({ ...design, colours: { ...design.colours, ink: "#eeeeee" } }), null);
  assert.equal(resolveMerchantStorefrontDesign({ ...design, composition: { ...layout, sections: ["hero", "products", "products"] } }), null);
  assert.equal(resolveMerchantStorefrontDesign({ ...design, themeId: "canvas" }), null);
  const page = renderToStaticMarkup(<ThemedShop theme={{ ...selected.theme, ...selected.appearance.colours }}
    composition={selected.design.composition} brand="Ola" headline="Ola Design House" view="home"
    source="merchant" palette="theme" motion="off" font="serif" market="NG"
    merchantPreview={{ intro: "West African style, made our way.", marketSelector: <span>Nigeria</span>,
      collections: <a href="/collections">Explore collections</a>, menu: [], content: <p>Ola’s delivery information</p> }}
    shopping={{ products: gallery, loading: false, error: "", retry() {}, cartCount: 0, openCart() {}, selectProduct() {} }} />);
  assert.deepEqual([...page.matchAll(/data-home-section="([^"]+)"/g)].map(match => match[1]), layout.sections);
  assert.match(page, /data-product-layout="list"/);
  assert.match(page, /data-photo-ratio="landscape"/);
  assert.match(page, /Ola’s delivery information/);
  assert.match(page, /₦/);
  assert.doesNotMatch(page, /Explore collections|SAMPLE PRODUCTS/);
});
