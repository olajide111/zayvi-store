'use client';
import MerchantSizePicker from "./MerchantSizePicker";
import {useEffect,useState,type CSSProperties,type ReactNode} from 'react';
import Link from 'next/link';
import {Search,ShoppingBag,Menu,X,Plus,Minus} from 'lucide-react';
import {designDemoProducts,type StudioProduct} from '@/lib/theme-studio';
import {usesSharedCatalogue} from '@/lib/theme-preview-engine';
import type {StudioTheme} from '@/lib/theme-registry';
import {useThemeMerchantContent,MerchantStory,MerchantSocial} from './ThemeMerchantContent';
import {themeCatalogue,themeProductPrice,formatThemePrice} from '@/lib/theme-catalogue';
import {customColours} from '@/lib/theme-colours';
import s from './shop.module.css';
import ProductVideoLink from "./ProductVideoLink";
import ProductPhotoPlaceholder from "./ProductPhotoPlaceholder";
import AfricanShopExperience, { type AdireHomepageCampaign } from './AfricanShopExperience';
import african from './african-shops.module.css';
import Showroom from './Showroom';
import {SHOWROOM_DEMO_PRODUCTS} from '@/lib/showroom-demo';
import PremiumExperience from './PremiumExperience';
import OriginalThemeHome from './OriginalThemeHome';
import ComposedStorefrontHome from './ComposedStorefrontHome';
import compositionStyles from './storefront-composition.module.css';
import { defaultStorefrontComposition, themeCompositions, type StorefrontComposition } from '@/lib/storefront-composition';
const palettes:Record<string,{canvas:string;ink:string;accent:string;accentInk:string}>={light:{canvas:'#f9fafb',ink:'#1d2936',accent:'#263d57',accentInk:'#ffffff'},dark:{canvas:'#171c22',ink:'#f5f7fa',accent:'#e1e8ed',accentInk:'#1c2830'},forest:{canvas:'#eef4ed',ink:'#203e2d',accent:'#28523a',accentInk:'#ffffff'}};
function ProductPhoto({product,className,portrait=false}:{product:StudioProduct;className?:string;portrait?:boolean}){const [failed,setFailed]=useState(false);return failed||!product.image?(portrait?<div className={`${className||""} ${s.photoFrame}`}><ProductPhotoPlaceholder name={product.name}/></div>:<div className={`${className||''} ${s.photoFallback}`}>{product.category}<span>{product.name}</span></div>):<img className={className} src={product.image} alt={product.name} referrerPolicy="no-referrer" loading="lazy" onError={()=>setFailed(true)}/>;}
type StorefrontShopping = {
 products: StudioProduct[];
 loading: boolean;
 error: string;
 retry: () => void;
 cartCount: number;
 openCart: () => void;
 selectProduct: (id: string, sku?: string) => void;
};

export default function ThemedShop({theme,brand,headline,motion,font,view:initialView,source,palette,showroom,colourInput,market,sampleProducts,initialCategory,shopping,mainLandmark=true,merchantAbout,merchantPreview,composition:customComposition}:{/** False only when the page around the theme already provides the one <main>. */mainLandmark?:boolean;composition?:StorefrontComposition;merchantPreview?:{intro?:string;marketSelector:ReactNode;collections?:ReactNode;collectionName?:string;homeHref?:string;browseHref?:string;browseCollections?:boolean;collectionContent?:ReactNode;content?:ReactNode;campaign?:AdireHomepageCampaign;menu:ReadonlyArray<{anchor:string;label:string}>};merchantAbout?:{title:string;body:string};shopping?:StorefrontShopping;initialCategory?:string;sampleProducts?:StudioProduct[];market?:'GB'|'NG';colourInput?:Record<string,string>;showroom?:string;theme:StudioTheme;brand:string;headline:string;motion:string;font:string;view:string;source:string;palette:string}){
 const [view,setView]=useState(['home','collection','product','bag'].includes(initialView)?initialView:'home'),[previewProducts,setProducts]=useState<StudioProduct[]>(source==='store'?[]:sampleProducts||(theme.id==='cinema'?SHOWROOM_DEMO_PRODUCTS:designDemoProducts(theme))),[selected,setSelected]=useState(''),[bag,setBag]=useState<Record<string,number>>({}),[filter,setFilter]=useState(initialCategory||'All'),[query,setQuery]=useState(''),[menu,setMenu]=useState(false),[status,setStatus]=useState(''),[previewLoad,setLoad]=useState(source==='store'?'loading':'demo');
 const [selectedSku, setSelectedSku] = useState("");
 const [catalogueMarket,setCatalogueMarket]=useState<'GB'|'NG'|null>(null);
 const isStorefront = Boolean(shopping);
 const isMerchantPreview = source === 'merchant';
 const activeMarket = shopping ? market : catalogueMarket;
 const merchant=useThemeMerchantContent(source==='store'?activeMarket??null:null);
 const products = shopping?.products ?? previewProducts;
 const load = shopping ? (shopping.loading ? 'loading' : shopping.error ? 'error' : 'store') : previewLoad;
 const addLabel = merchantPreview ? 'Add to bag' : shopping ? 'Add to cart' : 'Add to preview bag';
 const [retry,setRetry]=useState(0);
 useEffect(()=>{if(isStorefront)return;setBag({});setSelected('');if(source!=='store'){setProducts(sampleProducts||(theme.id==='cinema'?SHOWROOM_DEMO_PRODUCTS:designDemoProducts(theme)));setLoad('demo');return;}setProducts([]);setCatalogueMarket(null);setLoad('loading');const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),15000);let active=true;async function fetchProducts(){try{const r=await fetch('/api/storefront/products'+(market?`?market=${market}`:''),{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error();const payload=await r.json();const list=themeCatalogue(payload);if(active){setCatalogueMarket(payload.market);setProducts(list);setLoad('store');}}catch{if(active){setProducts([]);setLoad('error');}}finally{clearTimeout(timer);}}void fetchProducts();return()=>{active=false;clearTimeout(timer);controller.abort();};},[source,theme,retry,market,sampleProducts,isStorefront]);
 const colours=palette==='custom'?customColours(colourInput,theme):palettes[palette]||theme;
 const composition = isMerchantPreview ? customComposition ??
  (theme.id === 'flexible' ? defaultStorefrontComposition : themeCompositions[theme.id]) : undefined;
 const composedHome = Boolean(composition && !theme.premium && !['original', 'adire', 'accra'].includes(theme.id));
 const hero = (composition?.featuredProductId && products.find(p => p.id === composition.featuredProductId)) || products[0];
 const product=products.find(p=>p.id===selected)||(shopping&&selected?undefined:hero);
 const selectedSize = product?.merchantVariants?.find(variant => variant.sku === selectedSku && variant.stock > 0);
 const detailPrice = product && themeProductPrice(selectedSize?.price ? { ...product, price: Number(selectedSize.price) } : product);
 const categories=['All',...new Set(products.map(p=>p.category))];
 const visible=products.filter(p=>(filter==='All'||p.category===filter)&&`${p.name} ${p.category}`.toLowerCase().includes(query.trim().toLowerCase()));
 const count=shopping?.cartCount??Object.values(bag).reduce((sum,n)=>sum+n,0),lines=products.filter(p=>bag[p.id]>0);
 const totals=lines.reduce<Record<string,number>>((acc,p)=>{acc[p.currency]=(acc[p.currency]||0)+p.price*bag[p.id];return acc;},{});
 const price=themeProductPrice;
 const story=merchantAbout ?? (merchant?.about.status==='published'&&merchant.about.title&&merchant.about.body?{title:merchant.about.title,body:merchant.about.body}:undefined);
 const Main=mainLandmark?'main':'div';
 const merchantCollection = merchantPreview?.menu.find(item => item.anchor === "merchant-preview-collection");
 const merchantLinks = merchantPreview?.menu.filter(item => item.anchor !== "merchant-preview-collection");
 const style={'--canvas':colours.canvas,'--ink':colours.ink,'--accent':colours.accent,'--accent-ink':colours.accentInk,'--heading':font==='serif'||(font!=='sans'&&theme.serif)?'Georgia, serif':'Arial, sans-serif'} as CSSProperties;
 function navigate(next:string){
  setMenu(false);
  if(next==='bag'&&shopping){shopping.openCart();return;}
  setView(next);setStatus('');window.scrollTo({top:0,behavior:'instant'});
 }
 function shopLink(label:string, className?:string){
  return merchantPreview?.browseHref
    ? <Link className={className} href={merchantPreview.browseHref} aria-current={merchantPreview.browseCollections ? 'page' : undefined} onClick={()=>setMenu(false)}>{label}</Link>
    : <button className={className} onClick={()=>{setFilter("All");navigate('collection');}}>{label}</button>;
 }
 function open(p:StudioProduct){setSelected(p.id);setSelectedSku('');navigate('product');}
 function add(p:StudioProduct, sku?: string){
  if(p.availability==='unavailable')return;
  if(shopping){
   if (p.merchantVariants?.length && !sku) {
    open(p);
    return;
   }
   const variant = p.merchantVariants?.find(item => item.sku === sku && item.stock > 0);
   if (p.merchantVariants?.length && !variant) return;
   shopping.selectProduct(p.id, variant?.sku);
   if(merchantPreview)setStatus(`${p.name}${variant ? ` · ${variant.size}` : ""} added to your bag.`);
   return;
  }
  setBag(b=>({...b,[p.id]:Math.min(10,(b[p.id]||0)+1)}));
  setStatus(`${p.name} added to the preview bag. No order created.`);
 }
 function grid(limit?:number){return <div className={s.productGrid}>{visible.slice(0,limit).map(p=><article key={p.id} className={s.productCard}><button className={s.productOpen} onClick={()=>open(p)}><ProductPhoto product={p} className={s.cardPhoto}/><span>{p.category}</span><h3>{p.name}</h3>{p.brand && <span>{p.brand}</span>}<p>{price(p)}</p></button><ProductVideoLink href={p.videoUrl}/><button className={s.add} disabled={p.availability==='unavailable'} onClick={()=>add(p)}>{p.availability==='unavailable'?'Currently unavailable':<>{p.merchantVariants?.length ? "Choose size" : addLabel} <Plus size={15}/></>}</button></article>)}</div>;}
 return <div className={`${s.shop} ${theme.id==='adire'?african.adire:theme.id==='accra'?african.accra:''}`} style={style} data-merchant-theme={merchantPreview ? '' : undefined} data-palette={palette} data-layout={theme.layout} data-product-layout={composition?.products} data-photo-ratio={composition?.photos} data-theme={theme.id} data-motion={motion==='off'?'off':motion==='expressive'?'expressive':'subtle'}>
 {!shopping&&<div className={s.previewRibbon}>{source==='store'?(usesSharedCatalogue(theme)?'STORE CATALOGUE · SHARED LAYOUT PREVIEW':'STORE CATALOGUE PREVIEW'):isMerchantPreview?'PRIVATE MERCHANT CATALOGUE · LAYOUT PREVIEW':'DEMO STORE · SAMPLE PRODUCTS & PRICES'} · NO ORDERS OR PAYMENTS</div>}
 <header className={s.header}><button onClick={()=>setMenu(!menu)} aria-label={menu?'Close navigation':'Open navigation'} aria-expanded={menu} className={s.menuButton}>{menu?<X/>:<Menu/>}</button>{merchantPreview?.homeHref ? <Link href={merchantPreview.homeHref} className={s.brand} onClick={()=>setMenu(false)}>{brand.trim()||theme.name}</Link> : <button className={s.brand} onClick={()=>navigate('home')}>{brand.trim()||theme.name}</button>}<nav aria-label="Preview store navigation">{shopLink(merchantCollection?.label ?? "Shop collection")}{merchantLinks
    ? merchantLinks.map(item => <a key={item.anchor} href={`#${item.anchor}`} onClick={() => setMenu(false)}>{item.label}</a>)
    : <button onClick={()=>navigate('about')}>Our story</button>}</nav>{merchantPreview?.marketSelector}<button className={s.bagButton} onClick={()=>navigate('bag')} aria-label={`Open ${shopping&&!merchantPreview?"shopping cart":"preview bag"}, ${count} items`}><ShoppingBag size={20}/><span>Bag ({count})</span></button></header>
 {menu&&<nav className={s.mobileMenu} aria-label="Mobile preview navigation">{merchantPreview?.homeHref ? <Link href={merchantPreview.homeHref} onClick={()=>setMenu(false)}>Home</Link> : <button onClick={()=>navigate('home')}>Home</button>}{shopLink(merchantCollection?.label ?? "Shop collection")}{merchantLinks
    ? merchantLinks.map(item => <a key={item.anchor} href={`#${item.anchor}`} onClick={() => setMenu(false)}>{item.label}</a>)
    : <button onClick={()=>navigate('about')}>Our story</button>}<button onClick={()=>navigate('bag')}>Shopping bag ({count})</button></nav>}
 {!merchantPreview?.browseCollections && !(view==='home' && composedHome) && merchantPreview?.collections}
 <Main>{load==='loading'?<div className={s.empty} role="status">Loading your store’s public catalogue…</div>:load==='error'?<div className={s.empty} role="alert"><h1>Store catalogue unavailable</h1><p>{shopping?.error || 'Return to the studio and select Demo collection, or retry when the store catalogue is available.'}</p><button type="button" className={s.primary} onClick={shopping?.retry??(()=>setRetry(v=>v+1))}>Retry catalogue</button></div>:<>
 {view==='home'&&composedHome&&composition&&<ComposedStorefrontHome composition={composition} headline={headline||theme.headline}
  intro={merchantPreview?.intro}
  image={hero && <button onClick={()=>open(hero)} aria-label={`View ${hero.name}`}><ProductPhoto product={hero} className={s.heroPhoto}/></button>}
  browse={shopLink("Browse all products",compositionStyles.browse)}
  collections={merchantPreview?.collections ?? (categories.length>1 && <div className={s.composedCategories}>
    {categories.slice(1).map(category=><button key={category} onClick={()=>{setFilter(category);navigate('collection');}}>{category}</button>)}
  </div>)}
  products={products.length ? grid(composition.products==='four'?8:6) : <p>No products in this market yet.</p>}
  information={merchantPreview?.content ?? (story && <section className={s.section}><h2>{story.title}</h2><p>{story.body}</p></section>)} />}
 {view==='home'&&!composedHome&&(theme.id==='original'?<OriginalThemeHome addLabel={addLabel} products={products} headline={headline||theme.headline} onOpen={open} onAdd={add} onBrowse={category=>{setFilter(category||'All');navigate('collection');}}/>:theme.id==='adire'||theme.id==='accra'?<AfricanShopExperience addLabel={addLabel} story={story} id={theme.id} products={products} headline={headline||theme.headline} demo={source==='demo'} merchantIntro={merchantPreview?.intro} merchantName={merchantPreview ? brand.trim() : undefined} buyerPreview={Boolean(merchantPreview)} campaign={merchantPreview?.campaign} onOpen={open} onAdd={add} onBrowse={category=>{setFilter(category||'All');navigate('collection');}}/>:<>{theme.id==='cinema'?<Showroom storefront={isStorefront} initialVersion={showroom} motion={motion} products={products} onOpen={open} onAdd={add}/>:<section className={s.hero}><div className={s.heroCopy}><p className={s.kicker}>{theme.family==='grocery'?'THE EVERYDAY SELECTION':theme.family==='wholesale'?'THE TRADE COLLECTION':'A NEW PERSPECTIVE'}</p><h1>{headline||theme.headline}</h1>{merchantPreview
    ? merchantPreview.intro && <p className={s.heroDescription}>{merchantPreview.intro}</p>
    : <p className={s.heroDescription}>Discover the collection, thoughtfully presented. Find something that feels like you.</p>}<button className={s.primary} onClick={()=>navigate('collection')}>Explore the collection</button></div><div className={s.heroMedia}>{hero?<button onClick={()=>open(hero)} aria-label={`Discover ${hero.name}`}><ProductPhoto product={hero} className={s.heroPhoto}/></button>:<div className={s.photoFallback}>Your collection starts here.</div>}<span>{hero?hero.name:'Add products to begin'}</span><div className={s.orbitLine} aria-hidden="true"/></div></section>}
 {theme.premium&&theme.id!=='cinema'&&<PremiumExperience id={theme.id} products={products} demo={source!=='store'&&!isMerchantPreview} story={story} onOpen={open}/>}
 <section className={s.categories}><p className={s.kicker}>DISCOVER YOUR WAY</p><div>{categories.filter(c=>c!=='All').map(c=><button key={c} onClick={()=>{setFilter(c);navigate('collection');}}>{c}</button>)}</div></section>
 <section className={s.featured}><div className={s.sectionHeading}><div><p className={s.kicker}>THE COLLECTION</p><h2>Made for your everyday.</h2></div><button onClick={()=>navigate('collection')}>View all products</button></div>{products.length?grid(4):<p>{isMerchantPreview ? 'No catalogue items for this market.' : 'No publicly available products in this market.'}</p>}</section>
 {!merchantPreview&&<section className={s.story}><div><p className={s.kicker}>A LITTLE ABOUT US</p><h2>Good things.<br/>Your own point of view.</h2></div><div>{source==='store'?<MerchantStory content={merchant} summary/>:isMerchantPreview?(story?<p>{story.body}</p>:<p>Publish your store story to preview it here.</p>):<p>Your brand story belongs here. Share what you make, what matters to your business and what makes your collection different.</p>}<button className={s.textLink} onClick={()=>navigate('about')}>Discover our story</button></div></section>}</>)}
 {view==='collection'&&<section className={s.collection}>{merchantPreview?.collectionName && merchantPreview.browseHref && <Link className={s.textLink} href={merchantPreview.browseHref}>Back to collections</Link>}<p className={s.kicker}>FIND YOUR EVERYDAY</p><h1>{merchantPreview?.collectionName ?? (merchantPreview?.browseCollections ? "Shop collections" : "The collection.")}</h1>{merchantPreview?.browseCollections && merchantPreview.collections}{merchantPreview?.collectionName && !products.length ? <p role="status">Coming soon. We’re sourcing this collection.</p> : merchantPreview?.browseCollections && !products.length ? null : <><div className={s.collectionTools}><label><Search size={18}/><span className={s.srOnly}>Search products</span><input placeholder="Search this collection" value={query} onChange={e=>setQuery(e.target.value)}/></label><label><span className={s.srOnly}>Product category</span><select value={filter} onChange={e=>setFilter(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label><span role="status">{visible.length} products</span></div>{visible.length?grid():<div className={s.empty}><p>No products match this selection.</p><button onClick={()=>{setFilter('All');setQuery('');}}>Clear filters</button></div>}</>}</section>}
 {view==='product'&&(product?<section className={s.productDetail}><div className={s.detailImage}><ProductPhoto product={product} className={s.productPhoto} portrait={theme.id==="adire"}/></div><div><button className={s.textLink} onClick={()=>navigate('collection')}>Back to collection</button><p className={s.kicker}>{product.category}</p><h1>{product.name}</h1>{product.brand && <p>{product.brand}</p>}<p className={s.detailPrice}>{detailPrice}</p><p className={s.productDescription}>{product.description}</p><ProductVideoLink href={product.videoUrl}/>
  {Boolean(product.variantLabels?.length) && <details><summary>Available colours and sizes</summary><ul>{product.variantLabels?.map(label => <li key={label}>{label}</li>)}</ul></details>}
  {Boolean(product.merchantVariants?.length) && <div className={s.sizePicker}>
    <MerchantSizePicker key={product.id} variants={product.merchantVariants!} sku={selectedSku} onSelect={setSelectedSku} formatPrice={amount=>themeProductPrice({ ...product, price: Number(amount) })} />
  </div>}
  <button className={s.primary} disabled={product.availability==='unavailable' || Boolean(product.merchantVariants?.length && !product.merchantVariants.some(variant => variant.sku === selectedSku && variant.stock > 0))} onClick={()=>add(product, selectedSku || undefined)}>{product.availability==='unavailable'?'Currently unavailable':addLabel}</button>{!shopping&&<p className={s.safetyNote}>Design preview only. This does not reserve stock or create an order.</p>}<details><summary>About this preview</summary><p>{source==='store'?'Product information comes from the current public store catalogue.':isMerchantPreview?'Products come from your private merchant catalogue. Photos appear only when supported by this catalogue.':'Product names, imagery and prices are demonstration content.'} {merchantPreview ? "Delivery and totals are reviewed in test checkout." : "Delivery and checkout settings are not simulated."}</p></details></div></section>:<section className={s.empty}><h1>No product to preview yet.</h1><button onClick={()=>navigate('collection')}>View collection</button></section>)}
 {view==='bag'&&!shopping&&<section className={s.bag}><p className={s.kicker}>YOUR SELECTION</p><h1>The shopping bag.</h1>{lines.length?<div className={s.bagGrid}><div>{lines.map(p=><article key={p.id} className={s.bagLine}><ProductPhoto product={p} className={s.bagPhoto}/><div><button onClick={()=>open(p)}>{p.name}</button><p>{price(p)}</p><div className={s.quantity}><button aria-label={`Decrease ${p.name} quantity`} onClick={()=>setBag(b=>({...b,[p.id]:Math.max(0,b[p.id]-1)}))}><Minus size={16}/></button><span>{bag[p.id]}</span><button disabled={bag[p.id]>=10} aria-label={`Increase ${p.name} quantity`} onClick={()=>setBag(b=>({...b,[p.id]:Math.min(10,b[p.id]+1)}))}><Plus size={16}/></button><button onClick={()=>setBag(b=>({...b,[p.id]:0}))}>Remove</button></div></div></article>)}</div><aside><h2>Preview subtotal</h2>{Object.entries(totals).map(([currency,amount])=><p key={currency} className={s.subtotal}>{formatThemePrice(amount,currency)}</p>)}<p>Checkout is unavailable in the theme studio. No shipping, tax or payment has been calculated.</p><button className={s.primary} onClick={()=>navigate('collection')}>Continue exploring</button></aside></div>:<div className={s.empty}><p>Your preview bag is empty.</p><button className={s.primary} onClick={()=>navigate('collection')}>Explore the collection</button></div>}</section>}
 {view==='about'&&<section className={s.about}><p className={s.kicker}>OUR STORY</p><h1>{brand.trim()||theme.name}.<br/>A point of view.</h1>{source==='store'?<MerchantStory content={merchant}/>:isMerchantPreview?(story?<p>{story.body}</p>:<p>Publish your store story to preview it here.</p>):<p>This is a sample story page. Introduce your business, your collection and the people behind it. Replace these words with your own story before publishing.</p>}<button className={s.primary} onClick={()=>navigate('collection')}>Explore the collection</button></section>}
 </>}{view==='collection' && merchantPreview?.collectionContent}{!(view==='home' && composedHome) && merchantPreview?.content}</Main>
 {status&&<div className={s.feedback} role="status">{status}<button onClick={()=>navigate('bag')}>View bag ({count})</button><button onClick={()=>setStatus('')} aria-label="Dismiss bag message"><X size={16}/></button></div>}
 <footer className={s.footer}><div><strong>{brand.trim()||theme.name}</strong>{!merchantPreview && <p>A storefront with your point of view.</p>}</div><div>{shopLink("Collection")}{!merchantPreview && <button onClick={()=>navigate('about')}>Our story</button>}<button onClick={()=>navigate('bag')}>Your bag</button></div>{source==='store'&&activeMarket&&<MerchantSocial content={merchant}/>}<p>{theme.name} by Zayvi{shopping?'':' · Design preview'}</p></footer></div>;
}
