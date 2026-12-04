import type {StudioProduct} from './theme-studio';
/**
 * The one price formatter for every storefront theme. Naira uses the en-NG locale ("₦42,500.00")
 * and pounds the en-GB locale ("£42.00"). It only formats; it never converts the amount.
 */
export function formatThemePrice(amount:number,currency:string):string{
 return new Intl.NumberFormat(currency==='NGN'?'en-NG':'en-GB',{style:'currency',currency}).format(amount);
}
export const themeProductPrice=(p:Pick<StudioProduct,'price'|'currency'>)=>formatThemePrice(p.price,p.currency);
/** Values a live catalogue row must have to be sold. A row that carries any other value is dropped. */
const SELLABLE={status:'active',lifecycleStatus:'active',availabilityStatus:'available'} as const;
/** Preview only: retain explicit server market prices; never convert currencies. */
export function themeCatalogue(value:unknown):StudioProduct[]{
 if(!value||typeof value!=='object')throw new Error('Invalid catalogue response.');
 const payload=value as Record<string,unknown>;
 if(!['GB','NG'].includes(String(payload.market))||!Array.isArray(payload.products))throw new Error('Missing catalogue market.');
 const currency=payload.market==='NG'?'NGN':'GBP';
 if(payload.currency!==currency)throw new Error('Catalogue currency does not match its market.');
 return payload.products.flatMap((value:unknown)=>{
  if(!value||typeof value!=='object')return [];
  const p=value as Record<string,unknown>;
  // Second safety check behind the products API: never show a sold-out, draft or retired row.
  if(Object.entries(SELLABLE).some(([key,expected])=>p[key]!==undefined&&p[key]!==expected))return [];
  if(typeof p.id!=='string'||!p.id||typeof p.name!=='string'||!p.name.trim()||p.currency!==currency||p.marketCode!==payload.market||typeof p.price!=='number'||!Number.isFinite(p.price)||p.price<0)return [];
  const image=typeof p.image==='string'&&(/^https:\/\//i.test(p.image)||/^\/(?!\/)/.test(p.image))?p.image:'';
  return [{id:p.id,name:p.name,image,price:p.price,currency,category:typeof p.category==='string'?p.category:'Collection',description:typeof p.longDesc==='string'?p.longDesc:typeof p.desc==='string'?p.desc:'',...(typeof p.availabilityStatus==='string'?{availability:p.availabilityStatus}:{})}];
 });
}
