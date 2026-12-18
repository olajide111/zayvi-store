'use client';
import Link from 'next/link';
import { Eye, PanelsTopLeft } from 'lucide-react';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import AdminPageHeading,{adminAction} from '@/components/admin/AdminPageHeading';
import {ALL_STUDIO_THEMES as THEME_DESIGNS} from '@/lib/theme-registry';
import {designDemoProducts,BUSINESS_TYPES,themeFitsIndustry} from '@/lib/theme-studio';
import s from './studio.module.css';
import {groupedThemes,themeCardSpan} from './theme-gallery-groups';
type ThemeReference = { id: string; name: string };

export default function ThemeGallery({
 initialIndustry = 'All', initialStyle = 'All', merchant = false, showFlexibleStorefront = false, publishedTheme, draftTheme,
}: {
 initialIndustry?: string;
 initialStyle?: string;
 merchant?: boolean;
 showFlexibleStorefront?: boolean;
 publishedTheme?: ThemeReference;
 draftTheme?: ThemeReference;
}) {
 const hasExactRecommendation=THEME_DESIGNS.some(t=>(initialIndustry==='All'||themeFitsIndustry(t,initialIndustry))&&(initialStyle==='All'||t.collection===initialStyle));
 const [industry,setIndustry]=useState(initialIndustry),[style,setStyle]=useState(hasExactRecommendation?initialStyle:'All'),[query,setQuery]=useState(''),[access,setAccess]=useState(merchant?'Available':'All');
 const themes=THEME_DESIGNS.filter(t=>(access==='All'||(access==='Preview only'?t.premium||t.reviewOnly:access==='Additional'?t.reviewOnly:access==='Premium'?t.premium:!t.premium&&!t.reviewOnly))&&(industry==='All'||themeFitsIndustry(t,industry))&&(style==='All'||t.collection===style)&&`${t.name} ${t.description}`.toLowerCase().includes(query.toLowerCase()));
 const themeBase=merchant?'/platform/app/workspace/themes':'/admin/themes';
 const contentHref='/platform/app/workspace/content#storefront-design';
 const themeState = (id: string) => id === publishedTheme?.id ? 'Published in Preview' : id === draftTheme?.id ? 'Saved draft' : null;
 return <main data-merchant-theme-gallery={merchant || undefined}><AdminPageHeading section="Storefront" title={merchant?"Choose a storefront theme":"A storefront that feels like you."} description={merchant?"Try a theme with your catalogue, then choose it in the storefront editor.":"Explore the collection, then open a full-window design studio."}><Link className={adminAction} href={merchant?contentHref:'/admin/get-started'}>{merchant?'Back to storefront editor':'Help me choose'}</Link></AdminPageHeading>
 <div className={s.galleryWrap}>
 {merchant && (publishedTheme || draftTheme) && <section className={s.currentThemes} aria-label="Your storefront themes">
   <PanelsTopLeft size={21} aria-hidden="true" />
   <dl>
     {publishedTheme && <div><dt>Published in Preview</dt><dd>{publishedTheme.name}</dd></div>}
     {draftTheme && <div><dt>Saved draft</dt><dd>{draftTheme.name}</dd></div>}
   </dl>
   <Link href="/platform/app/workspace/preview" className={s.showcaseLink}><Eye size={16} aria-hidden="true" /> Buyer preview</Link>
 </section>}
 {merchant && showFlexibleStorefront && <section className={s.flexibleOption}>
   <div><h2>Flexible storefront</h2><p>Arrange your homepage sections, choose a product layout, and use custom brand colours.</p></div>
   <Link href={`${themeBase}/flexible?source=catalogue`} className={s.showcaseLink}>Preview storefront</Link>
   <Link href="/platform/app/workspace/content?theme=flexible#storefront-design" className={s.primary}>Build your own</Link>
 </section>}
 {!merchant&&<div className={s.collectionIntro}><p className={s.kicker}>THE ZAYVI COLLECTION</p><h2>Your next chapter<br/>starts here.</h2><p>Considered classics. Expressive originals. Explore each design as a complete shopping preview.</p><span>Explore demos · Save designs · Review Preview releases</span></div>}
{!merchant&&<><p className={s.premiumIntro}><strong>Six additional directions are now in the gallery.</strong> Open their demos or customise them as a platform administrator. Seller plan access will be assigned separately.</p><p className={s.premiumIntro}><strong>Free regional signatures.</strong> Explore Adire & Accra alongside the London-inspired Mayfair, Camden & Soho. Both markets can use any regional signature.</p><p className={s.premiumIntro}><strong>Six premium design previews</strong> — explore Cinema, Maison, Prism, Muse, Terra and District. Pricing has not been announced. No purchases or unlocks are available yet.</p></>}<div className={s.galleryFilters}><label>Search<input placeholder="Search by theme name" value={query} onChange={e=>setQuery(e.target.value)}/></label><label>Your business<select value={industry} onChange={e=>setIndustry(e.target.value)}><option value="All">All businesses</option>{BUSINESS_TYPES.map(i=><option key={i}>{i}</option>)}</select></label><label>Collection<select value={style} onChange={e=>setStyle(e.target.value)}><option value="All">All collections</option><option>Signature</option><option>Expressive</option></select></label><label>Access<select value={access} onChange={e=>setAccess(e.target.value)}>{merchant?<><option value="Available">Available to use</option><option>Preview only</option><option value="All">All designs</option></>:<><option>All</option><option>Free</option><option>Premium</option><option>Additional</option></>}</select></label></div>
 {!hasExactRecommendation&&<p className={s.resultCount}>We’ve included all visual styles for your business so you have a useful starting point.</p>}
 <p className={s.resultCount} role="status">{themes.length} designs{industry!=='All'?` for ${industry.toLowerCase()}`:''}</p>
 <div>{groupedThemes(themes).map(group=><section key={group.id} className={s.galleryGroup} aria-labelledby={`theme-group-${group.id}`}><div className={s.galleryGroupHeading}>{!merchant&&<span>{group.themes.length} DESIGNS</span>}<h2 id={`theme-group-${group.id}`}>{group.title}</h2><p>{group.note}</p></div><div className={s.galleryGrid}>{group.themes.map((t,i)=><article className={s.galleryCard} key={t.id} data-current-theme={merchant && Boolean(themeState(t.id)) || undefined} style={{'--theme-span':themeCardSpan(group.themes.length,i,3),'--theme-tablet-span':themeCardSpan(group.themes.length,i,2)} as CSSProperties}><Link href={`${themeBase}/${t.id}`} className={s.cover} aria-label={merchant?`Preview ${t.name}`:`Open ${t.name} design studio`} style={{background:t.canvas,color:t.ink}} data-layout={t.layout} data-theme={t.id}>{t.id==='original'||t.directionFamily||t.signatureFamily||['adire','accra'].includes(t.id)?<GalleryPreview src={merchant?`${themeBase}/${t.id}/canvas`:t.directionFamily?`/admin/themes/directions/${t.directionFamily}/canvas?device=desktop`:`/admin/themes/${t.id}/preview?source=demo`} title={`${t.name} design overview`} canvas={t.canvas}/>:<><div className={s.coverNav}>{t.name.toUpperCase()}<span>THE COLLECTION</span></div><div className={s.coverContent}><h3 style={{fontFamily:t.serif?'Georgia,serif':'Arial,sans-serif'}}>{t.headline}</h3><img src={designDemoProducts(t)[0].image} alt="" loading="lazy"/><span style={{background:t.accent,color:t.accentInk}}>Discover the collection</span></div></>}</Link><div className={s.galleryDetails}><div><h3>{t.name}</h3><span>{merchant?(themeState(t.id) ?? (t.reviewOnly||t.premium?'Preview only':'Available to use')):t.reviewOnly?'New · Plan pending':t.premium?'Premium · Locked':`Free · ${t.collection}`}</span></div><p>{t.description}</p>{!merchant&&t.premium&&<><ul className={s.premiumFeatures}>{t.features?.map(f=><li key={f}>{f}</li>)}</ul><p className={s.lockNote}>Preview available. Customisation is locked; pricing and paid access are coming later.</p></>}<p className={s.tags}>{t.industries.join(' · ')}</p><Link href={`${themeBase}/${t.id}${merchant?'':'/demo'}`} className={merchant?s.showcaseLink:s.primary}>{merchant?"Showcase demo":`Open ${t.name} demo`}</Link>{merchant&&<Link href={`${themeBase}/${t.id}?source=catalogue`} className={s.primary}>Try with my catalogue</Link>}</div></article>)}</div></section>)}</div>
 {!themes.length&&<div className={s.empty}><h3>No themes match this combination.</h3><button onClick={()=>{setIndustry('All');setStyle('All');setQuery('');setAccess('All');}}>Show all designs</button></div>}
 {!merchant&&<div className={s.galleryBottom}><h3>Start with your business, not a blank page.</h3><p>Tell us what you sell and we’ll suggest a starting point. You can change your design later.</p><Link className={s.primary} href="/admin/get-started">Find my starting point</Link></div>}</div></main>;
}

function GalleryPreview({src,title,canvas}:{src:string;title:string;canvas:string}){
 const box=useRef<HTMLDivElement>(null),[size,setSize]=useState([390,340]);
 useEffect(()=>{const el=box.current;if(!el)return;const observer=new ResizeObserver(([entry])=>setSize([Math.max(1,entry.contentRect.width),Math.max(1,entry.contentRect.height)]));observer.observe(el);return()=>observer.disconnect();},[]);
 const scale=size[0]/1440;
 return <div ref={box} style={{position:'relative',width:'100%',height:'100%',overflow:'hidden'}}><iframe className={s.directionCover} src={src} title={title} aria-hidden="true" loading="lazy" tabIndex={-1} style={{width:1440,height:size[1]/scale,transform:`translateX(-50%) scale(${scale})`,background:canvas}}/></div>;
}
