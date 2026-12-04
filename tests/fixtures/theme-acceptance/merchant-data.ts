/**
 * Real-shaped merchant data for the theme acceptance suite.
 *
 * This is NOT demo content. It has the same shape as the rows the live
 * storefront API receives from the database (see lib/storefront-products.ts)
 * and it goes through the same rules as app/api/storefront/products/route.ts
 * (only active, available products in the requested market are published).
 * Names, prices and links are invented so no real merchant is described.
 *
 * Deliberately awkward cases are included: variants, a missing image, a very
 * long title, characters that must be escaped, a sold-out item, a draft item,
 * and products that only sell in one market.
 */
import type {StorefrontProduct} from '../../../lib/storefront-products';
import type {ThemeMerchantContent} from '../../../lib/theme-merchant-content';

export type FixtureMarket='GB'|'NG';
export const MARKET_CURRENCY:Record<FixtureMarket,'GBP'|'NGN'>={GB:'GBP',NG:'NGN'};

type Row=StorefrontProduct&{marketCode:FixtureMarket};
function row(market:FixtureMarket,p:Partial<Row>&Pick<Row,'id'|'name'|'price'|'category'>):Row{
  return {
    canonicalCode:p.id.toUpperCase(),slug:p.id,image:'',images:[],currency:MARKET_CURRENCY[market],marketCode:market,
    emoji:'',desc:'',longDesc:'',features:[],colors:[],sizes:[],
    status:'active',lifecycleStatus:'active',publicationStatus:'published',availabilityStatus:'available',
    ...p,
  };
}

export const LONG_TITLE='Hand-dyed indigo cotton kaftan with embroidered neckline, matching head wrap and a detachable belt, relaxed unisex fit, sizes 8 to 22';
export const ESCAPE_TITLE='Tola & Bode\'s "Gift" Box <Large>';

/** One list per market: the price is the merchant's own price for that market, never converted. */
const PRICES:Record<string,{GB:number;NG:number}>={
  'wrap-dress':{GB:68,NG:42500},
  'indigo-kaftan':{GB:95,NG:61000},
  'raffia-tote':{GB:42,NG:26000},
  'shea-set':{GB:24.5,NG:15750},
  'gift-box':{GB:36,NG:22400},
  'cafe-creme-soap':{GB:12,NG:7500},
  'sold-out-bag':{GB:55,NG:34000},
  'draft-scarf':{GB:30,NG:19000},
};

function productsFor(market:FixtureMarket):Row[]{
  const p=(id:string)=>PRICES[id][market];
  return [
    row(market,{id:'wrap-dress',name:'Ankara wrap midi dress',price:p('wrap-dress'),category:'Clothing',
      image:'https://images.example-merchant.test/wrap-dress.jpg',desc:'A wrap dress cut from printed cotton.',longDesc:'Printed cotton wrap dress with a tie waist and side pockets. Machine washable at 30 degrees.',
      sizes:['S','M','L','XL'],colors:[{name:'Terracotta',hex:'#B5543A'},{name:'Indigo',hex:'#2A3A6B'}],features:['Cotton','Side pockets']}),
    row(market,{id:'indigo-kaftan',name:LONG_TITLE,price:p('indigo-kaftan'),category:'Clothing',
      image:'/uploads/indigo-kaftan.webp',desc:'A relaxed hand-dyed kaftan.',longDesc:'Hand-dyed indigo cotton. Each piece varies slightly in colour.',sizes:['8-12','14-18','20-22'],colors:[{name:'Indigo',hex:'#2A3A6B'}]}),
    row(market,{id:'raffia-tote',name:'Woven raffia tote',price:p('raffia-tote'),category:'Bags',image:'',
      desc:'A tote woven from natural raffia.',longDesc:'Natural raffia with a cotton lining. No photograph has been uploaded yet.'}),
    row(market,{id:'shea-set',name:'Shea body butter set',price:p('shea-set'),category:'Beauty',
      image:'https://images.example-merchant.test/shea-set.jpg',desc:'Three jars of unscented shea butter.',longDesc:'Three 100 ml jars of unscented shea butter.'}),
    row(market,{id:'gift-box',name:ESCAPE_TITLE,price:p('gift-box'),category:'Gifts',
      image:'https://images.example-merchant.test/gift-box.jpg',desc:'A boxed gift set.',longDesc:'A boxed gift set with a handwritten card.',sizes:['Small','Large']}),
    row(market,{id:'cafe-creme-soap',name:'Café crème soap bar',price:p('cafe-creme-soap'),category:'Beauty',
      image:'https://images.example-merchant.test/soap.jpg',desc:'Cold-process soap.',longDesc:'Cold-process soap scented with coffee and cream.'}),
    // Not publishable: sold out and draft rows must never reach a shopper.
    row(market,{id:'sold-out-bag',name:'Sold out leather satchel',price:p('sold-out-bag'),category:'Bags',image:'https://images.example-merchant.test/satchel.jpg',availabilityStatus:'out_of_stock'}),
    row(market,{id:'draft-scarf',name:'Unpublished draft scarf',price:p('draft-scarf'),category:'Clothing',status:'draft',lifecycleStatus:'draft',publicationStatus:'draft'}),
  ];
}

/** Rows the merchant has set up, before the storefront API filters them. */
export function rawRows(market:FixtureMarket):Row[]{return productsFor(market);}

/** Same rules as app/api/storefront/products/route.ts. */
export function publishedRows(market:FixtureMarket):Row[]{
  return rawRows(market).filter(p=>p.status==='active'&&p.lifecycleStatus==='active'&&p.availabilityStatus==='available'&&Number.isFinite(p.price));
}

export type Scenario='full'|'empty'|'one-product'|'photo-missing-first';
/** The JSON body the public catalogue endpoint returns. */
export function apiPayload(market:FixtureMarket,scenario:Scenario='full'){
  const rows=publishedRows(market);
  // 'photo-missing-first' puts the product with no photograph where every theme's hero and first rail look.
  const noPhotoFirst=[...rows].sort((a,b)=>Number(Boolean(a.image))-Number(Boolean(b.image)));
  const products=scenario==='empty'?[]:scenario==='one-product'?rows.slice(0,1):scenario==='photo-missing-first'?noPhotoFirst:rows;
  return {source:'postgresql',total:products.length,market,currency:MARKET_CURRENCY[market],products};
}

export const NOT_PUBLISHED_NAMES=['Sold out leather satchel','Unpublished draft scarf'];
export const BRAND='Ayo & Sade Studio';
export const HEADLINE='Cloth, cared for.';

/** Merchant-published content for the story page and footer. */
export const merchantContent=(market:FixtureMarket):ThemeMerchantContent=>({
  market,
  about:{status:'published',title:'Our story',body:market==='GB'
    ?'We are two sisters making clothes and body care in a small London studio.'
    :'We are two sisters making clothes and body care in Lagos, Nigeria.'},
  social:{status:'ready',links:{instagram:'https://www.instagram.com/ayoandsade/',tiktok:'https://www.tiktok.com/@ayoandsade'}},
});

/** Navigation a merchant would expect to publish. The theme components have no way to receive it yet. */
export const merchantNavigation=[
  {label:'Size guide',href:'/pages/size-guide'},
  {label:'Delivery and returns',href:'/pages/delivery-and-returns'},
  {label:'Contact us',href:'/pages/contact'},
];
