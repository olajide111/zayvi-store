// Team Two a11y fixes: proves the corrected text colours meet WCAG 2.2 AA (4.5:1 for normal text)
// by reading the real CSS values and the real theme colours, then computing the contrast ratio.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LONDON_SIGNATURE_THEMES} from '../lib/theme-registry';
import {REFINED_PRODUCTS,type RefinedFamily} from '../components/storefront-directions/zdx-refined-data';

const css=readFileSync('components/storefront-directions/zdx-refined.module.css','utf8');
const tsx=readFileSync('components/storefront-directions/ZdxRefinedStorefronts.tsx','utf8');

const rgb=(hex:string)=>{const h=hex.replace('#','');return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16));};
/** CSS color-mix(in srgb, a p%, b) for opaque colours. */
const mix=(a:string,b:string,p:number)=>{const A=rgb(a),B=rgb(b);return '#'+A.map((v,i)=>Math.round(v*p/100+B[i]*(100-p)/100).toString(16).padStart(2,'0')).join('');};
const luminance=(hex:string)=>{const [r,g,b]=rgb(hex).map(v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4;});return 0.2126*r+0.7152*g+0.0722*b;};
const contrast=(a:string,b:string)=>{const [hi,lo]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (hi+0.05)/(lo+0.05);};
const AA=4.5;

/** The ink share inside `color-mix(in srgb,var(--r-ink) N%,var(--r-bg))` for a given CSS rule. */
function inkShare(selector:string){
 const at=css.indexOf(selector+'{');assert(at>=0,`rule ${selector} exists`);
 const body=css.slice(at,css.indexOf('}',at));
 const m=/color:color-mix\(in srgb,var\(--r-ink\) (\d+)%,var\(--r-bg\)\)/.exec(body);assert(m,`${selector} uses an ink/background mix`);return Number(m[1]);
}
/** Theme identity colours exactly as written in ZdxRefinedStorefronts.tsx (the preview defaults). */
function identity(family:RefinedFamily){
 const m=new RegExp(`'${family}':\\{[^}]*bg:'(#[0-9A-Fa-f]{6})',ink:'(#[0-9A-Fa-f]{6})',accent:'(#[0-9A-Fa-f]{6})'`).exec(tsx);assert(m,`identity for ${family}`);
 return {bg:m[1],ink:m[2],accent:m[3]};
}

test('contrast helper matches known WCAG reference values',()=>{
 assert.equal(contrast('#000000','#FFFFFF').toFixed(1),'21.0');
 assert.equal(contrast('#767676','#FFFFFF').toFixed(2),'4.54');
 assert.equal(contrast('#F4D5D8','#C82F3D').toFixed(1),'3.9'); // the Camden failure reported in docs/team-two/a11y-qa.md
});

test('Camden and Mayfair footer text on the accent band reaches 4.5:1 without changing the palette',()=>{
 for(const id of ['camden','mayfair'] as const){
  const theme=LONDON_SIGNATURE_THEMES.find(t=>t.id===id)!;
  const rule=new RegExp(`\\.root\\[data-refined=${id}\\] \\.footer\\{[^}]*--r-muted:color-mix\\(in srgb,var\\(--r-on\\) (\\d+)%,var\\(--r-accent\\)\\)`).exec(css);
  assert(rule,`${id} footer muted rule`);
  const text=mix(theme.accentInk||'#FFFFFF',theme.accent,Number(rule[1]));
  const ratio=contrast(text,theme.accent);
  assert(ratio>=AA,`${id} footer ${text} on ${theme.accent} is ${ratio.toFixed(2)}:1`);
 }
 const camden=LONDON_SIGNATURE_THEMES.find(t=>t.id==='camden')!;
 assert.equal(camden.canvas,'#F1F0EC');assert.equal(camden.accent,'#C82F3D');
});

test('caption, scene note and empty-bag text reach 4.5:1 on every refined theme surface',()=>{
 const families=Object.keys(REFINED_PRODUCTS) as RefinedFamily[];
 for(const selector of ['.artCaption','.sohoSceneNote','.empty p','.formaPair>div:first-child>span']){
  const share=inkShare(selector);
  for(const family of families){
   const {bg,ink,accent}=identity(family);
   const text=mix(ink,bg,share);
   // Surfaces these texts sit on: product-art tints (11-20% of each product colour), the accent/ink
   // tinted art panels used by Atelier Minimal, Mayfair, Camden and the Soho scene, and the panel colour.
   const surfaces=[bg,mix(bg,ink,94),mix(accent,bg,5),mix(accent,bg,7),mix(accent,bg,12),mix(accent,bg,18),mix(ink,bg,5)];
   if(family==='canvas')surfaces.push('#f7f7f7');
   for(const p of REFINED_PRODUCTS[family])for(const share2 of [11,12,14,15,20])surfaces.push(mix(p.colour,bg,share2));
   for(const surface of surfaces){
    const ratio=contrast(text,surface);
    assert(ratio>=AA,`${family} ${selector} ${text} on ${surface} is ${ratio.toFixed(2)}:1`);
   }
  }
 }
});

test('caption and scene-note text is no longer 4 to 7px',()=>{
 const sizes=[...css.matchAll(/(?:\.artCaption|\.sohoSceneNote)\{[^}]*?font-size:(\d+)px/g)].map(m=>Number(m[1]));
 assert(sizes.length>=6,'caption size rules found');
 for(const size of sizes)assert(size>=9,`caption font-size ${size}px`);
});

test('search submit, compare checkboxes and nav buttons meet the 24px target size',()=>{
 assert.match(css,/\.search button\{[^}]*min-width:44px/);
 assert.match(css,/\.compareCheck input,\.specIndex input\{width:24px;height:24px/);
 assert.match(css,/\.compareCheck input\{width:24px;height:24px\}/);
 assert.match(css,/\.nav button\{[^}]*min-width:24px/);
});
