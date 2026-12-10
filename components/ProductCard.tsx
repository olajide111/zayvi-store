'use client';
import {useState} from 'react';
import Link from 'next/link';
import type {StorefrontProduct} from '@/lib/storefront-products';
import {productPath} from '@/lib/storefront-market';
import s from './original.module.css';
import shop from './pilots/default-store-shop.module.css';
import CatalogueImage from './CatalogueImage';
import { ArrowRight } from 'lucide-react';
import { cleanProductTitle } from '@/lib/product-cleaning';

type Props={product:StorefrontProduct;onView:(p:StorefrontProduct)=>void;onAdd:(p:StorefrontProduct,qty?:number,color?:string,size?:string)=>void;defaultDesign?:boolean};

export default function ProductCard({product:p,onView,onAdd,defaultDesign=false}:Props){
 const [failed,setFailed]=useState(false),options=p.colors.length>0||p.sizes.length>0;
 const price=new Intl.NumberFormat(p.marketCode==='NG'?'en-NG':'en-GB',{style:'currency',currency:p.currency||(p.marketCode==='NG'?'NGN':'GBP')}).format(Number(p.price));
 const displayTitle = cleanProductTitle(p.name);

 if (defaultDesign) return (
  <article className={shop.card}>
   <button type="button" className={shop.cardPhoto} aria-label={`Quick shop ${displayTitle}`} aria-haspopup="dialog" onClick={()=>onView(p)}>
    <CatalogueImage src={p.image} alt={displayTitle} fallback={displayTitle} loading="lazy" />
   </button>
   <div>
    <p className={shop.cardCategory}>{p.category}</p>
    <Link className={shop.cardTitle} href={productPath(p.id,p.marketCode)}>{displayTitle}</Link>
    <p className={shop.cardPrice}>{price}</p>
    <button type="button" className={shop.choose} aria-haspopup="dialog" onClick={()=>onView(p)}>
     {options ? "Choose options" : "Quick shop"} <ArrowRight size={14} aria-hidden="true" />
    </button>
   </div>
  </article>
 );

 return <article className={s.card}><div className={s.photo}><Link href={productPath(p.id,p.marketCode)} aria-label={`View ${displayTitle}`}>{p.image&&!failed?<img src={p.image} alt={displayTitle} loading="lazy" onError={()=>setFailed(true)}/>:<div className={s.placeholder}>Image unavailable · {displayTitle}</div>}</Link><button className={s.quick} onClick={()=>onView(p)} aria-label={`Quick view ${displayTitle}`}>Quick view ↗</button></div><div className={s.cardInfo}><span className={s.categoryLabel}>{p.category}</span><Link className={s.productName} href={productPath(p.id,p.marketCode)}>{displayTitle}</Link><div className={s.cardBottom}><span className={s.price}>{price}</span><button onClick={()=>options?onView(p):onAdd(p,1)} aria-label={`${options?'Choose options for':'Add to preview cart:'} ${displayTitle}`}>{options?'Choose options':'Add to cart +'}</button></div><p className={s.note}>Preview catalogue · No live purchase</p></div></article>;
}
