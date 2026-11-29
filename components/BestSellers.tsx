'use client';
import Image from 'next/image';
import type {StorefrontProduct} from '@/lib/storefront-products';
import ProductCard from './ProductCard';
import s from './original.module.css';
import preview from './default-storefront.module.css';

const previewImages = [
 '/demo-photos/textiles-detail.webp',
 '/demo-photos/denim.webp',
 '/demo-photos/puffer.webp',
];

type Props={products:StorefrontProduct[];onView:(p:StorefrontProduct)=>void;onAdd:(p:StorefrontProduct,qty?:number,color?:string,size?:string)=>void;defaultDesign?:boolean};
export default function BestSellers({products,onView,onAdd,defaultDesign}:Props){
 if(!products.length)return null;
 const featured=products.slice(0,4);
 const placeholders=defaultDesign ? previewImages.slice(0,4-featured.length) : [];
 return <section className={s.section}><div className={s.sectionHead}><div>
  {defaultDesign ? <h2>The current collection.</h2> : <>
   <p className={s.eyebrow}>MEET THE COLLECTION</p><h2>The current edit.</h2><p className={s.muted}>A first look at what’s available to explore in your market.</p>
  </>}
 </div></div><div className={defaultDesign ? `${s.productGrid} ${preview.collectionGrid}` : s.productGrid}>
  {featured.map(p=><ProductCard key={p.id} product={p} onView={onView} onAdd={onAdd}/>)}
  {placeholders.map(image=><article key={image} className={`${s.card} ${preview.sampleCard}`} data-preview-placeholder>
   <div className={s.photo}><Image src={image} alt="" fill sizes="(max-width: 880px) 50vw, 25vw" /></div>
   <p className={preview.sampleLabel}>Sample display</p>
  </article>)}
 </div></section>;
}
