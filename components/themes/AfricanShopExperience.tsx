'use client';
import AdireHero from "./AdireHero";
import ThemeIcon from "./ThemeIcon";
import {useState,type ReactNode} from 'react';
import {ArrowRight,ArrowUpRight,Plus} from 'lucide-react';
import type {StudioProduct} from '@/lib/theme-studio';
import s from './african-shops.module.css';
import {themeProductPrice} from '@/lib/theme-catalogue';
import ProductPhotoPlaceholder from './ProductPhotoPlaceholder';
import type {PublishedStory} from './PremiumExperience';
function Picture({p,className}:{p:StudioProduct;className?:string}){const [failed,setFailed]=useState(false);return !p.image?<ProductPhotoPlaceholder name={p.name}/>:failed?<div className={s.noImage}>Image unavailable<br/>{p.name}</div>:<img src={p.image} alt={p.name} referrerPolicy="no-referrer" className={className} onError={()=>setFailed(true)} loading="lazy"/>;}
export type AdireHomepageCampaign = {
  hero: ReactNode;
  collections: ReactNode;
  collectionsHref: string;
  browseHref: string;
  sections: ReadonlyArray<{ name: string; href: string }>;
};

export default function AfricanShopExperience({id,products,headline,demo,story,merchantIntro,merchantName,buyerPreview=false,campaign,addLabel='Add to preview bag',onOpen,onAdd,onBrowse}:{story?:PublishedStory;merchantIntro?:string;merchantName?:string;buyerPreview?:boolean;campaign?:AdireHomepageCampaign;addLabel?:string;id:'adire'|'accra';products:StudioProduct[];headline:string;demo:boolean;onOpen:(p:StudioProduct)=>void;onAdd:(p:StudioProduct)=>void;onBrowse:(category?:string)=>void}){
 const categories=[...new Set(products.map(p=>p.category))],hero=products[0];
 const price=themeProductPrice;
 if(id==='adire')return <div className={s.attire} data-adire-editorial>
  <AdireHero
    headline={headline || 'Cloth with presence. Style with roots.'}
    label={`${merchantName ?? "Adire"} / THE ATTIRE HOUSE`}
    intro={buyerPreview ? merchantIntro : "A wardrobe with a sense of occasion. Explore expressive silhouettes, layered cloth and the art of dressing with presence."}
    actions={campaign ? <>
      <a className={s.campaignLink} href={campaign.browseHref}>Shop the collection <ArrowUpRight size={18} aria-hidden="true" /></a>
      <div className={s.attireIndex}>
        {campaign.sections.map(({ name, href }) => <a className={s.campaignIndexLink} key={href} href={href}>{name}<ArrowRight size={15} aria-hidden="true" /></a>)}
      </div>
    </> : <>
      <button onClick={() => onBrowse()}>{buyerPreview ? "Shop the collection" : "Enter the attire house"} <ArrowUpRight size={21}/></button>
      <div className={s.attireIndex}>{categories.slice(0,4).map((c,i)=><button key={c} onClick={()=>onBrowse(c)}><small>{String(i+1).padStart(2, "0")}</small>{c}<ArrowRight size={15}/></button>)}</div>
    </>}
    compact={buyerPreview && !hero && !campaign}
    campaign={Boolean(campaign)}
    portrait={campaign?.hero ?? ((hero || !buyerPreview) && <>
      {hero ? <button onClick={() => onOpen(hero)} aria-label={`Explore ${hero.name}`}><Picture p={hero}/></button> : demo ? <p>Your campaign image belongs here.</p> : null}
      <span className={s.portraitNumber}>01</span>
      {(hero || demo) && <div><span>{demo ? 'ILLUSTRATED ATTIRE CONCEPT' : 'FROM YOUR COLLECTION'}</span><strong>{hero?.name || 'Your next collection'}</strong></div>}
    </>)}
  />
  <div className={s.attireBand}><span>CLOTH / SILHOUETTE / OCCASION</span><span>YOUR STYLE, WITH ROOTS.</span></div>
  <section className={s.occasion}>
    <div><span className={s.label}>DRESS FOR YOUR MOMENT</span><h2>For the gathering.<br/><em>For the everyday.</em></h2></div>
    {campaign ? <p>West African clothing and textiles for everyday wear and special occasions.</p>
      : buyerPreview && !products.length ? <p>No products are listed for this market yet.</p>
      : <p>Different shapes, one strong point of view. Give every piece its place in the story.</p>}
    {campaign ? <a className={s.campaignBrowse} href={campaign.collectionsHref}>Explore featured collections <ArrowUpRight size={18} aria-hidden="true" /></a>
      : products.length > 0 && <button onClick={() => onBrowse()}>Explore the collection <ArrowUpRight size={18}/></button>}
  </section>
  {campaign?.collections}
  {products.length > 0 && <section className={s.attireGrid}>{products.map((p,i)=><article key={p.id}><button className={s.attireArt} onClick={()=>onOpen(p)}><Picture p={p}/><span>{String(i+1).padStart(2, "0")} / {p.category}</span></button><div><button onClick={()=>onOpen(p)}>{p.name}</button><strong>{price(p)}</strong></div><button className={s.addPiece} disabled={p.availability === "unavailable"} onClick={()=>onAdd(p)}>{p.availability === "unavailable" ? "Currently unavailable" : <>{addLabel} <Plus size={16}/></>}</button></article>)}</section>}
  {!campaign && <section className={s.attireStatement}><span className={s.label}>A MODERN INTERPRETATION</span><h2>Tradition has<br/><em>room to move.</em></h2>{demo?<p>Original sample garment concepts inspired by African attire. Real stores should credit the people, materials and processes behind each piece.</p>:story?<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{story.body.slice(0,320)}</p>:null}<button onClick={()=>onBrowse()}>Find your silhouette <ArrowRight size={19}/></button></section>}
 </div>;
 return <div className={s.city}>
  <section className={s.cityHero}><div className={s.cityPoster}><span>ACCRA / THE CITY EDIT</span><h1>{headline||'A city full of good finds.'}</h1>{buyerPreview ? merchantIntro && <p>{merchantIntro}</p> : <p>Your daily carry. Your listening room. Your next little discovery.</p>}<button onClick={()=>onBrowse()}>Shop the city edit <ArrowRight size={20}/></button><span className={s.cityStamp}>GOOD<br/>FINDS<br/>{"HERE "}<ThemeIcon name="external"/></span></div><div className={s.cityStack}>{products.slice(0,2).map((p,i)=><button key={p.id} onClick={()=>onOpen(p)}><Picture p={p}/><span>EDIT / 0{i+1}</span><strong>{p.name}<ArrowUpRight size={20}/></strong></button>)}</div></section>
  <section className={s.departments}><div><span className={s.label}>TAKE YOUR TURN</span><h2>Pick a corner.</h2></div><div>{categories.map((c,i)=><button key={c} onClick={()=>onBrowse(c)}><span>0{i+1}</span><strong>{c}</strong><ArrowUpRight size={23}/></button>)}</div></section>
  <section className={s.cityEdit}><div className={s.cityTitle}><h2>The everyday line-up.</h2><button onClick={()=>onBrowse()}>Everything in the edit <ArrowRight size={17}/></button></div><div className={s.cityGrid}>{products.map((p,i)=><article key={p.id}><button className={s.cityArt} onClick={()=>onOpen(p)}><Picture p={p}/><span>{p.category}</span></button><div><button onClick={()=>onOpen(p)}>{p.name}</button><strong>{price(p)}</strong></div><button className={s.cityAdd} disabled={p.availability === "unavailable"} onClick={()=>onAdd(p)}>{p.availability === "unavailable" ? "Currently unavailable" : <>{addLabel} <Plus size={16}/></>}</button><span className={s.cityNo}>/0{i+1}</span></article>)}</div></section>
  <section className={s.cityClosing}><span>ACCRA / KEEP EXPLORING</span><h2>Many corners.<br/>One good market.</h2><button onClick={()=>onBrowse()}>Find your next good thing <ArrowUpRight size={22}/></button></section>
 </div>;
}
