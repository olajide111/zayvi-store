'use client';
import {useEffect,useState,useRef,type CSSProperties} from 'react';
import {Search,ShoppingBag,Menu,X,Plus,Minus} from 'lucide-react';
import {designDemoProducts,type StudioProduct} from '@/lib/theme-studio';
import {usesSharedCatalogue} from '@/lib/theme-preview-engine';
import type {StudioTheme} from '@/lib/theme-registry';
import {useThemeMerchantContent,MerchantStory,MerchantSocial} from './ThemeMerchantContent';
import {themeCatalogue,themeProductPrice,formatThemePrice} from '@/lib/theme-catalogue';
import {customColours} from '@/lib/theme-colours';
import s from './shop.module.css';
import AfricanShopExperience from './AfricanShopExperience';
import african from './african-shops.module.css';
import Showroom from './Showroom';
import {SHOWROOM_DEMO_PRODUCTS} from '@/lib/showroom-demo';
import PremiumExperience from './PremiumExperience';
import OriginalThemeHome from './OriginalThemeHome';
import EverydayEditHome from './EverydayEditHome';
import CleanCommerceHome from './CleanCommerceHome';
import {PRODUCT_PLACEHOLDER,BANNER_PLACEHOLDER} from '@/lib/product-placeholder';
import {PRODUCT_PLACEHOLDER} from '@/lib/product-placeholder';
const palettes:Record<string,{canvas:string;ink:string;accent:string;accentInk:string}>={light:{canvas:'#f9fafb',ink:'#1d2936',accent:'#263d57',accentInk:'#ffffff'},dark:{canvas:'#171c22',ink:'#f5f7fa',accent:'#e1e8ed',accentInk:'#1c2830'},forest:{canvas:'#eef4ed',ink:'#203e2d',accent:'#28523a',accentInk:'#ffffff'}};
function ProductPhoto({product,className}:{product:StudioProduct;className?:string}){const [failed,setFailed]=useState(false);const src=failed||!product.image?PRODUCT_PLACEHOLDER:product.image;return <img className={className} src={src} alt={product.name} loading="lazy" onError={()=>setFailed(true)} style={{objectFit:'cover',width:'100%',height:'100%'}}/>;}
type StorefrontShopping = {
 products: StudioProduct[];
 loading: boolean;
 error: string;
 retry: () => void;
 cartCount: number;
 openCart: () => void;
 selectProduct: (id: string) => void;
};

function FlyingItem({src, from, to, onDone}:{src:string;from:DOMRect;to:DOMRect;onDone:()=>void}){
 const ref=useRef<HTMLImageElement>(null);
 useEffect(()=>{
  const el=ref.current; if(!el) return;
  requestAnimationFrame(()=>{
   const dx=to.left+to.width/2 - (from.left+from.width/2);
   const dy=to.top+to.height/2 - (from.top+from.height/2);
   el.style.transform=`translate(${dx}px,${dy}px) scale(0.2)`;
   el.style.opacity='0.2';
  });
  const t=setTimeout(onDone,500);
  return ()=>clearTimeout(t);
 },[from,to,onDone]);
 return <img ref={ref} src={src} alt="" style={{position:'fixed',left:from.left,top:from.top,width:Math.min(from.width,72),height:Math.min(from.height,72),objectFit:'cover',pointerEvents:'none',zIndex:9999,transition:'transform .45s ease-out, opacity .45s',borderRadius:6,willChange:'transform'}} />;
}

function CleanCard({product, price, onOpen, onAdd, added}:{product:StudioProduct;price:(p:StudioProduct)=>string;onOpen:(p:StudioProduct)=>void;onAdd:(p:StudioProduct,e?:React.MouseEvent,origin?:DOMRect)=>void;added?:boolean}){
 const imgRef=useRef<HTMLDivElement>(null);
 return <article style={{border:'1px solid #eee',borderRadius:4,overflow:'hidden',display:'flex',flexDirection:'column'}}>
  <button type="button" onClick={()=>onOpen(product)} style={{border:'none',padding:0,background:'none',width:'100%',cursor:'pointer',display:'block'}}>
   <div ref={imgRef} style={{aspectRatio:'1',background:'#fafafa'}}>{<img src={product.image||PRODUCT_PLACEHOLDER} alt={product.name} style={{width:'100%',height:'100%',objectFit:'cover'}}/>}</div>
  </button>
  <div style={{padding:12,display:'flex',flexDirection:'column',gap:8,flex:1}}>
   <div style={{fontSize:10,color:'#888',textTransform:'uppercase',letterSpacing:0.4}}>{product.category}</div>
   <button type="button" onClick={()=>onOpen(product)} style={{border:'none',background:'none',padding:0,fontSize:14,fontWeight:600,cursor:'pointer',textAlign:'left',lineHeight:1.3}}>{product.name}</button>
   <div style={{marginTop:'auto',display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
    <span style={{fontSize:14,fontWeight:600}}>{price(product)}</span>
    <button type="button" onClick={(e)=>onAdd(product,e,imgRef.current?.getBoundingClientRect())} style={{background:'#000',color:'#fff',border:'none',padding:'8px 12px',fontSize:12,cursor:'pointer',borderRadius:3,fontWeight:600,whiteSpace:'nowrap',background:added?'#111':'#000',transform:added?'scale(0.96)':'none',transition:'transform .2s ease'}}>{added?'Added':'Add'}</button>
   </div>
  </div>
 </article>;
}

export default function ThemedShop({theme,brand,headline,motion,font,view:initialView,source,palette,showroom,colourInput,market,sampleProducts,initialCategory,shopping,mainLandmark=true}:{/** False only when the page around the theme already provides the one <main>. */mainLandmark?:boolean;shopping?:StorefrontShopping;initialCategory?:string;sampleProducts?:StudioProduct[];market?:'GB'|'NG';colourInput?:Record<string,string>;showroom?:string;theme:StudioTheme;brand:string;headline:string;motion:string;font:string;view:string;source:string;palette:string}){
 const [view,setView]=useState(['home','collection','product','bag'].includes(initialView)?initialView:'home'),[previewProducts,setProducts]=useState<StudioProduct[]>(source==='store'?[]:sampleProducts||(theme.id==='cinema'?SHOWROOM_DEMO_PRODUCTS:designDemoProducts(theme))),[selected,setSelected]=useState(''),[bag,setBag]=useState<Record<string,number>>({}),[filter,setFilter]=useState(initialCategory||'All'),[query,setQuery]=useState(''),[menu,setMenu]=useState(false),[status,setStatus]=useState(''),[previewLoad,setLoad]=useState(source==='store'?'loading':'demo');
 const [catalogueMarket,setCatalogueMarket]=useState<'GB'|'NG'|null>(null);
 const [fly,setFly]=useState<{src:string;from:DOMRect;to:DOMRect}|null>(null);
 const [bagPulse,setBagPulse]=useState(false);
 const [added,setAdded]=useState('');
 const bagRef=useRef<HTMLButtonElement>(null);
 const isStorefront = Boolean(shopping);
 const activeMarket = shopping ? market : catalogueMarket;
 const merchant=useThemeMerchantContent(source==='store'?activeMarket??null:null);
 const products = shopping?.products ?? previewProducts;
 const load = shopping ? (shopping.loading ? 'loading' : shopping.error ? 'error' : 'store') : previewLoad;
 const addLabel = shopping ? 'Add to cart' : 'Add to preview bag';
 const [retry,setRetry]=useState(0);
 useEffect(()=>{if(isStorefront)return;setBag({});setSelected('');if(source!=='store'){setProducts(sampleProducts||(theme.id==='cinema'?SHOWROOM_DEMO_PRODUCTS:designDemoProducts(theme)));setLoad('demo');return;}setProducts([]);setCatalogueMarket(null);setLoad('loading');const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),15000);let active=true;async function fetchProducts(){try{const r=await fetch('/api/storefront/products'+(market?`?market=${market}`:''),{cache:'no-store',signal:controller.signal});if(!r.ok)throw Error();const payload=await r.json();const list=themeCatalogue(payload);if(active){setCatalogueMarket(payload.market);setProducts(list);setLoad('store');}}catch{if(active){setProducts([]);setLoad('error');}}finally{clearTimeout(timer);}}void fetchProducts();return()=>{active=false;clearTimeout(timer);controller.abort();};},[source,theme,retry,market,sampleProducts,isStorefront]);
 const colours=palette==='custom'?customColours(colourInput,theme):palettes[palette]||theme,hero=products[0],product=products.find(p=>p.id===selected)||(shopping&&selected?undefined:hero);
 const categories=['All',...new Set(products.map(p=>p.category))];
 const visible=products.filter(p=>(filter==='All'||p.category===filter)&&`${p.name} ${p.category}`.toLowerCase().includes(query.trim().toLowerCase()));
 const count=shopping?.cartCount??Object.values(bag).reduce((sum,n)=>sum+n,0),lines=products.filter(p=>bag[p.id]>0);
 const totals=lines.reduce<Record<string,number>>((acc,p)=>{acc[p.currency]=(acc[p.currency]||0)+p.price*bag[p.id];return acc;},{});
 const price=themeProductPrice;
 const story=merchant?.about.status==='published'&&merchant.about.title&&merchant.about.body?{title:merchant.about.title,body:merchant.about.body}:undefined;
 const Main=mainLandmark?'main':'div';
 const style={'--canvas':colours.canvas,'--ink':colours.ink,'--accent':colours.accent,'--accent-ink':colours.accentInk,'--heading':font==='serif'||(font!=='sans'&&theme.serif)?'Georgia, serif':'Arial, sans-serif'} as CSSProperties;
 const isClean = theme.id==='clean-commerce';
 function navigate(next:string){
  setMenu(false);
  if(next==='bag'&&shopping){shopping.openCart();return;}
  setView(next);setStatus('');window.scrollTo({top:0,behavior:'instant'});
 }
 function open(p:StudioProduct){setSelected(p.id);navigate('product');}
 function add(p:StudioProduct, e?:React.MouseEvent, origin?:DOMRect){
  if(shopping){shopping.selectProduct(p.id);return;}
  setBag(b=>({...b,[p.id]:Math.min(10,(b[p.id]||0)+1)}));
  const bagEl=bagRef.current;
  const mobile = typeof window!=='undefined' && window.innerWidth < 700;
  const from = origin || (e?.currentTarget as HTMLElement)?.getBoundingClientRect();
  if(theme.id!=='clean-commerce' && !mobile && bagEl && p.image && from){
   const to=bagEl.getBoundingClientRect();
   setFly({src:p.image,from,to});
  }
  if(theme.id==='clean-commerce'){setAdded(p.id);setTimeout(()=>setAdded(''),900);}
  setBagPulse(true);
  setTimeout(()=>setBagPulse(false),mobile?300:600);
 }
 function cleanGrid(){
  return <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))',gap:14}}>{visible.map(p=><CleanCard key={p.id} product={p} price={price} onOpen={open} onAdd={add} added={added===p.id} />)}</div>;
 }
 function grid(limit?:number){return <div className={s.productGrid}>{visible.slice(0,limit).map(p=><article key={p.id} className={s.productCard}><button type="button" className={s.productOpen} onClick={()=>open(p)}><ProductPhoto product={p} className={s.cardPhoto}/><span>{p.category}</span><h3>{p.name}</h3><p>{price(p)}</p></button><button type="button" className={s.add} onClick={e=>add(p,e)}>{addLabel} <Plus size={15}/></button></article>)}</div>;}
 return <div className={`${s.shop} ${theme.id==='adire'?african.adire:theme.id==='accra'?african.accra:''}`} style={style} data-palette={palette} data-layout={theme.layout} data-theme={theme.id} data-motion={motion==='off'?'off':motion==='expressive'?'expressive':'subtle'}>
 {fly && <FlyingItem src={fly.src} from={fly.from} to={fly.to} onDone={()=>setFly(null)} />}
 {!shopping&&<div className={s.previewRibbon}>{source==='store'?(usesSharedCatalogue(theme)?'STORE CATALOGUE · SHARED LAYOUT PREVIEW':'STORE CATALOGUE PREVIEW'):'DEMO STORE · SAMPLE PRODUCTS & PRICES'} · NO ORDERS OR PAYMENTS</div>}
 <header className={s.header}><button type="button" onClick={()=>setMenu(!menu)} aria-label={menu?'Close navigation':'Open navigation'} aria-expanded={menu} className={s.menuButton}>{menu?<X/>:<Menu/>}</button><button type="button" className={s.brand} onClick={()=>navigate('home')}>{brand.trim()||theme.name}</button><nav aria-label="Preview store navigation"><button type="button" onClick={()=>navigate('collection')}>Shop collection</button><button type="button" onClick={()=>navigate('about')}>Our story</button></nav><button type="button" ref={bagRef} className={s.bagButton} onClick={()=>navigate('bag')} aria-label={`Open ${shopping?"shopping cart":"preview bag"}, ${count} items`} style={bagPulse?{transform:'scale(1.15)',transition:'transform .2s'}:{transition:'transform .2s'}}><ShoppingBag size={20}/><span>Bag ({count})</span></button></header>
 {menu&&<nav className={s.mobileMenu} aria-label="Mobile preview navigation"><button type="button" onClick={()=>navigate('home')}>Home</button><button type="button" onClick={()=>navigate('collection')}>Shop collection</button><button type="button" onClick={()=>navigate('about')}>Our story</button><button type="button" onClick={()=>navigate('bag')}>Shopping bag ({count})</button></nav>}
 <Main>{load==='loading'?<div className={s.empty} role="status">Loading your store’s public catalogue…</div>:load==='error'?<div className={s.empty} role="alert"><h1>Store catalogue unavailable</h1><p>{shopping?.error || 'Return to the studio and select Demo collection, or retry when the store catalogue is available.'}</p><button type="button" className={s.primary} onClick={shopping?.retry??(()=>setRetry(v=>v+1))}>Retry catalogue</button></div>:<>
 {view==='home'&&(theme.id==='everyday-edit'?<EverydayEditHome addLabel={addLabel} products={products} headline={headline||theme.headline} onOpen={open} onAdd={add} onBrowse={category=>{setFilter(category||'All');navigate('collection');}}/>:theme.id==='clean-commerce'?<CleanCommerceHome addLabel={addLabel} products={products} headline={headline||theme.headline} onOpen={open} onAdd={add} onBrowse={category=>{setFilter(category||'All');navigate('collection');}}/>:theme.id==='original'?<OriginalThemeHome addLabel={addLabel} products={products} headline={headline||theme.headline} onOpen={open} onAdd={add} onBrowse={category=>{setFilter(category||'All');navigate('collection');}}/>:theme.id==='adire'||theme.id==='accra'?<AfricanShopExperience addLabel={addLabel} story={story} id={theme.id} products={products} headline={headline||theme.headline} demo={source==='demo'} onOpen={open} onAdd={add} onBrowse={category=>{setFilter(category||'All');navigate('collection');}}/>:<>{theme.id==='cinema'?<Showroom storefront={isStorefront} initialVersion={showroom} motion={motion} products={products} onOpen={open} onAdd={add}/>:<section className={s.hero}><div className={s.heroCopy}><p className={s.kicker}>{theme.family==='grocery'?'THE EVERYDAY SELECTION':theme.family==='wholesale'?'THE TRADE COLLECTION':'A NEW PERSPECTIVE'}</p><h1>{headline||theme.headline}</h1><p className={s.heroDescription}>Discover the collection, thoughtfully presented. Find something that feels like you.</p><button type="button" className={s.primary} onClick={()=>navigate('collection')}>Explore the collection</button></div><div className={s.heroMedia}><img src={BANNER_PLACEHOLDER} alt="" className={s.heroPhoto}/><span>{theme.name}</span><div className={s.orbitLine} aria-hidden="true"/></div></section>}
 {theme.premium&&theme.id!=='cinema'&&<PremiumExperience id={theme.id} products={products} demo={source!=='store'} story={story} onOpen={open}/>}
 <section className={s.categories}><p className={s.kicker}>DISCOVER YOUR WAY</p><div>{categories.filter(c=>c!=='All').map(c=><button type="button" key={c} onClick={()=>{setFilter(c);navigate('collection');}}>{c}</button>)}</div></section>
 <section className={s.featured}><div className={s.sectionHeading}><div><p className={s.kicker}>THE COLLECTION</p><h2>Made for your everyday.</h2></div><button type="button" onClick={()=>navigate('collection')}>View all products</button></div>{products.length?grid(4):<p>No publicly available products in this market.</p>}</section>
 <section className={s.story}><div><p className={s.kicker}>A LITTLE ABOUT US</p><h2>Good things.<br/>Your own point of view.</h2></div><div>{source==='store'?<MerchantStory content={merchant} summary/>:<p>Your brand story belongs here. Share what you make, what matters to your business and what makes your collection different.</p>}<button type="button" className={s.textLink} onClick={()=>navigate('about')}>Discover our story</button></div></section></>)}
 {view==='collection'&&<section className={s.collection}><p className={s.kicker}>FIND YOUR EVERYDAY</p><h1>The collection.</h1><div className={s.collectionTools}><label><Search size={18}/><span className={s.srOnly}>Search products</span><input placeholder="Search this collection" value={query} onChange={e=>setQuery(e.target.value)}/></label><label><span className={s.srOnly}>Product category</span><select value={filter} onChange={e=>setFilter(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label><span role="status">{visible.length} products</span></div>{visible.length?(isClean?cleanGrid():grid()):<div className={s.empty}><p>No products match this selection.</p><button type="button" onClick={()=>{setFilter('All');setQuery('');}}>Clear filters</button></div>}</section>}
 {view==='product'&&(product?<section className={s.productDetail}><div className={s.detailImage}><ProductPhoto product={product} className={s.productPhoto}/></div><div><button type="button" className={s.textLink} onClick={()=>navigate('collection')}>Back to collection</button><p className={s.kicker}>{product.category}</p><h1>{product.name}</h1><p className={s.detailPrice}>{price(product)}</p><p className={s.productDescription}>{product.description}</p><button type="button" className={s.primary} onClick={e=>add(product,e)}>{addLabel}</button>{!shopping&&<p className={s.safetyNote}>Design preview only. This does not reserve stock or create an order.</p>}<details><summary>About this preview</summary><p>{source==='store'?'Product information comes from the current public store catalogue.':'Product names, imagery and prices are demonstration content.'} Delivery and checkout settings are not simulated.</p></details></div></section>:<section className={s.empty}><h1>No product to preview yet.</h1><button type="button" onClick={()=>navigate('collection')}>View collection</button></section>)}
 {view==='bag'&&!shopping&&<section className={s.bag}><p className={s.kicker}>YOUR SELECTION</p><h1>The shopping bag.</h1>{lines.length?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(280px,1fr))',gap:28,marginTop:32,alignItems:'start'}}><div>{lines.map(p=><article key={p.id} style={{display:'grid',gridTemplateColumns:'96px minmax(0,1fr)',gap:16,padding:'16px 0',borderTop:'1px solid rgba(0,0,0,.12)'}}><img src={p.image||PRODUCT_PLACEHOLDER} alt="" style={{width:96,height:120,objectFit:'cover',display:'block'}}/><div style={{minWidth:0}}><button type="button" onClick={()=>open(p)} style={{fontWeight:650,textAlign:'left',fontSize:16,lineHeight:1.35,overflowWrap:'anywhere'}}>{p.name}</button><p style={{margin:'8px 0 0',fontSize:14}}>{price(p)}</p><div style={{display:'flex',alignItems:'center',gap:10,marginTop:12,flexWrap:'wrap'}}><button type="button" aria-label={`Decrease ${p.name}`} onClick={()=>setBag(b=>({...b,[p.id]:Math.max(0,b[p.id]-1)}))} style={{width:36,height:36}}><Minus size={16}/></button><span>{bag[p.id]}</span><button type="button" disabled={bag[p.id]>=10} aria-label={`Increase ${p.name}`} onClick={()=>setBag(b=>({...b,[p.id]:Math.min(10,b[p.id]+1)}))} style={{width:36,height:36}}><Plus size={16}/></button><button type="button" onClick={()=>setBag(b=>({...b,[p.id]:0}))} style={{marginLeft:8,textDecoration:'underline',fontSize:13}}>Remove</button></div></div></article>)}</div><aside style={{border:'1px solid rgba(0,0,0,.15)',padding:20,alignSelf:'start'}}><h2 style={{fontSize:18,margin:'0 0 12px'}}>Preview subtotal</h2>{Object.entries(totals).map(([currency,amount])=><p key={currency} style={{fontSize:28,margin:'8px 0 16px'}}>{formatThemePrice(amount,currency)}</p>)}<p style={{fontSize:14,lineHeight:1.5}}>Checkout is unavailable in the theme studio. No shipping, tax or payment has been calculated.</p><button type="button" className={s.primary} onClick={()=>navigate('collection')}>Continue exploring</button></aside></div>:<div className={s.empty}><p>Your preview bag is empty.</p><button type="button" className={s.primary} onClick={()=>navigate('collection')}>Explore the collection</button></div>}</section>}
{view==='about'&&<section className={s.about}><p className={s.kicker}>OUR STORY</p><h1>{brand.trim()||theme.name}.<br/>A point of view.</h1>{source==='store'?<MerchantStory content={merchant}/>:<p>This is a sample story page. Introduce your business, your collection and the people behind it. Replace these words with your own story before publishing.</p>}<button type="button" className={s.primary} onClick={()=>navigate('collection')}>Explore the collection</button></section>}
 </>}</Main>
 <footer className={s.footer}><div><strong>{brand.trim()||theme.name}</strong><p>A storefront with your point of view.</p></div><div><button type="button" onClick={()=>navigate('collection')}>Collection</button><button type="button" onClick={()=>navigate('about')}>Our story</button><button type="button" onClick={()=>navigate('bag')}>Your bag</button></div>{source==='store'&&activeMarket&&<MerchantSocial content={merchant}/>}<p>{theme.name} by Zayvi{shopping?'':' · Design preview'}</p></footer></div>;
}
