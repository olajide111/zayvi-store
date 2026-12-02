'use client';
import DefaultStoreHeroFrame from './DefaultStoreHeroFrame';
import SizePicker from '../SizePicker';
import { ShoppingBag } from 'lucide-react';
import ThemeIcon from '../themes/ThemeIcon';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useEffect,useRef,useState} from 'react';
import {DEFAULT_STORE_PILOT,DEFAULT_STORE_SAMPLE_PRODUCTS,type DefaultStoreProduct} from '@/lib/default-store-pilot';
import {addDefaultStoreLine,bagKey,readDefaultStoreBag,DEFAULT_STORE_BAG_KEY,defaultStoreGallery,filterDefaultStoreProducts,relatedDefaultStoreProducts,updateDefaultStoreVariant,type DefaultStoreBagLine} from '@/lib/default-store-shopping';
import {defaultStoreHref as href,defaultStoreFiltersFromSearchParams,type DefaultStoreRoute} from '@/lib/default-store-navigation';
import type {DefaultStoreFilters} from '@/lib/default-store-shopping';
export type {DefaultStoreRoute} from '@/lib/default-store-navigation';
import defaultStyles from '../default-storefront.module.css';
import {animateToBag} from '@/lib/animate-to-bag';
import {useModalDialog} from '@/hooks/useModalDialog';
import s from './default-store-shop.module.css';
// Lead with one style per department, then fill complete product rows without duplicates.
const homeProducts=[...new Map([
 ...DEFAULT_STORE_PILOT.departments.flatMap(department=>DEFAULT_STORE_SAMPLE_PRODUCTS.filter(product=>product.category===department).slice(0,1)),
 ...DEFAULT_STORE_SAMPLE_PRODUCTS,
].map(product=>[product.id,product])).values()].slice(0,12);
const money=(amount:number)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(amount);
function Photo({src,name,className,priority=false}:{src:string;name:string;className?:string;priority?:boolean}){const [failed,setFailed]=useState('');return failed===src||!src?<div className={`${className||''} ${s.placeholder}`}>Image unavailable · {name}</div>:<img className={className} src={src} alt={name} loading={priority?'eager':'lazy'} decoding="async" onError={()=>setFailed(src)}/>;}
function Zoom({images,index,name,onChange,onClose}:{images:string[];index:number;name:string;onChange:(index:number)=>void;onClose:()=>void}){
 const dialog=useModalDialog(true,onClose);
 function step(delta:number){onChange((index+delta+images.length)%images.length);}
 return <div className={s.overlay} onClick={onClose}><div className={s.zoom} ref={dialog} role="dialog" aria-modal="true" aria-label={`${name} enlarged gallery`} tabIndex={-1} onClick={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==='ArrowRight'||event.key==='ArrowLeft'){event.preventDefault();step(event.key==='ArrowRight'?1:-1);}}}><button onClick={onClose} aria-label="Close enlarged image">Close <ThemeIcon name="close"/></button><Photo src={images[index]} name={`${name}, image ${index+1}`}/><div className={s.galleryControls}><button disabled={images.length<2} onClick={()=>step(-1)} aria-label="Previous enlarged image"><ThemeIcon name="left"/></button><span role="status">{index+1} / {images.length}</span><button disabled={images.length<2} onClick={()=>step(1)} aria-label="Next enlarged image"><ThemeIcon name="right"/></button></div></div></div>;
}
function ProductDetail({product,ready,onAdd,department,filters,quick=false}:{product:DefaultStoreProduct;ready:boolean;onAdd:(line:DefaultStoreBagLine)=>void;department?:string;filters:DefaultStoreFilters;quick?:boolean}){
 const [image,setImage]=useState(0),[size,setSize]=useState(''),[colour,setColour]=useState(''),[qty,setQty]=useState(1),[error,setError]=useState(''),[zoom,setZoom]=useState(false);
 const images=defaultStoreGallery([product.image,...product.images]);
 function add(){if(!size||!colour){setError('Choose a size and colour to continue.');return;}setError('');onAdd({productId:product.id,size,colour,qty});}
 return <section className={s.detail}><div className={s.productMedia}>{quick ? <Photo src={product.image} name={product.name} className={s.quickImage} /> : <><Link className={s.back} href={href('collection',department,undefined,filters)}><ThemeIcon name="left"/>{" Back to collection"}</Link><button className={s.mainPhoto} aria-label={`Enlarge ${product.name} image ${image+1}`} onClick={()=>setZoom(true)}><Photo src={images[image]||product.image} name={product.name} priority/><span>Tap to enlarge · {image+1}/{images.length}</span></button><div className={s.galleryControls}><button disabled={images.length<2} aria-label="Previous product image" onClick={()=>setImage(value=>(value-1+images.length)%images.length)}><ThemeIcon name="left"/></button><span role="status">Image {image+1} of {images.length}</span><button disabled={images.length<2} aria-label="Next product image" onClick={()=>setImage(value=>(value+1)%images.length)}><ThemeIcon name="right"/></button></div><div className={s.thumbnails} aria-label="Product image gallery">{images.map((src,index)=><button key={src} aria-label={`View ${product.name} image ${index+1}`} aria-pressed={image===index} onClick={()=>setImage(index)} onKeyDown={event=>{if(event.key==='ArrowRight'||event.key==='ArrowLeft'){event.preventDefault();const next=(index+(event.key==='ArrowRight'?1:-1)+images.length)%images.length;setImage(next);(event.currentTarget.parentElement?.children[next] as HTMLButtonElement)?.focus();}}}><Photo src={src} name={`${product.name} image ${index+1}`}/></button>)}</div><p className={s.note}>Illustrative style gallery · sample photography and options, not verified product views.</p></>}</div><div className={s.purchase}><p className={s.eyebrow}>DEFAULT STORE / {product.category}</p>{quick ? <h2>{product.name}</h2> : <h1>{product.name}</h1>}<p className={s.price}>{money(product.price)}</p><p>Explore the fit, colour and styling before adding your selection.</p><SizePicker sizes={product.sizes} selected={size} required guideId="default-store-size-guide" onSelect={value=>{setSize(value);setError('');}} /><fieldset><legend>Colour <span>— required</span></legend><div className={s.options}>{product.colours.map(value=><button key={value} aria-pressed={colour===value} onClick={()=>{setColour(value);setError('');}}>{value}</button>)}</div></fieldset><label className={s.quantity}>Quantity<button aria-label="Decrease product quantity" disabled={qty<=1} onClick={()=>setQty(value=>Math.max(1,value-1))}><ThemeIcon name="minus"/></button><output>{qty}</output><button aria-label="Increase product quantity" disabled={qty>=10} onClick={()=>setQty(value=>Math.min(10,value+1))}><ThemeIcon name="plus"/></button></label>{error&&<p role="alert" className={s.error}>{error}</p>}<div className={s.purchaseAction}><p>{size||'Choose size'} · {colour||'Choose colour'}</p><button className={s.primary} disabled={!ready} onClick={add}>Add to basket · {money(product.price*qty)}</button></div><p className={s.note}>Preview basket only. No order, stock reservation or payment is created.</p><details id="default-store-size-guide"><summary>Size guide & fit</summary><p>These are example size labels. Product-specific measurements, fit notes and age guidance must be added to real products before selling. Photos do not change when a sample colour is selected.</p></details><details><summary>Delivery & returns</summary><p>The store’s delivery coverage, charges and return policy are not configured yet. No free-delivery or return-period promise applies to this preview.</p></details></div>{zoom&&<Zoom images={images} index={image} name={product.name} onChange={setImage} onClose={()=>setZoom(false)}/>}</section>;
}
export function DefaultStoreBasketItem({line,product,productHref,onNavigate,onChange,onRemove,onEdit}:{line:DefaultStoreBagLine;product:DefaultStoreProduct;productHref:string;onNavigate:()=>void;onChange:(delta:number)=>void;onRemove:()=>void;onEdit:(size:string,colour:string)=>string|undefined}){
 const [editing,setEditing]=useState(false),[size,setSize]=useState(line.size),[colour,setColour]=useState(line.colour),[error,setError]=useState('');
 const editTrigger=useRef<HTMLButtonElement>(null),sizeControl=useRef<HTMLSelectElement>(null);
 useEffect(()=>{if(editing)sizeControl.current?.focus();},[editing]);
 function cancel(){setEditing(false);setError('');editTrigger.current?.focus();}
 return <article><Link href={productHref} onClick={onNavigate}><Photo src={product.image} name={product.name}/></Link><div><Link href={productHref} onClick={onNavigate}>{product.name}</Link><p>{line.size} · {line.colour}</p><p>{money(product.price)} each</p>
 <div className={s.lineControls}><button disabled={line.qty<=1} aria-label={`Decrease ${product.name}, ${line.size}, ${line.colour}`} onClick={()=>onChange(-1)}><ThemeIcon name="minus"/></button><output aria-label={`Quantity for ${product.name}, ${line.size}, ${line.colour}`}>{line.qty}</output><button disabled={line.qty>=10} aria-label={`Increase ${product.name}, ${line.size}, ${line.colour}`} onClick={()=>onChange(1)}><ThemeIcon name="plus"/></button></div>
 <div className={s.itemActions}><button ref={editTrigger} data-default-focus={`edit:${bagKey(line)}`} aria-expanded={editing} aria-label={`Edit size and colour for ${product.name}, ${line.size}, ${line.colour}`} onClick={()=>{setSize(line.size);setColour(line.colour);setError('');setEditing(value=>!value);}}>Edit options</button><button aria-label={`Remove ${product.name}, ${line.size}, ${line.colour}`} onClick={onRemove}>Remove</button></div>
 {editing&&<form className={s.variantEditor} onKeyDownCapture={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cancel();}}} aria-label={`Edit ${product.name} options`} onSubmit={event=>{event.preventDefault();const failure=onEdit(size,colour);if(failure){setError(failure);return;}setError('');setEditing(false);}}><label>Size<select ref={sizeControl} value={size} onChange={event=>setSize(event.target.value)}>{product.sizes.map(value=><option key={value}>{value}</option>)}</select></label><label>Colour<select value={colour} onChange={event=>setColour(event.target.value)}>{product.colours.map(value=><option key={value}>{value}</option>)}</select></label><p className={s.note}>Matching size and colour selections will combine into one basket line. Demo limit: 10 each.</p>{error&&<p role="alert" className={s.error}>{error}</p>}<div><button className={s.primary} type="submit">Save options</button><button className={s.secondary} type="button" onClick={cancel}>Cancel</button></div></form>}
 </div><strong>{money(product.price*line.qty)}</strong></article>;
}
export default function DefaultStoreShop({route}:{route:DefaultStoreRoute}){
 const searchParams=useSearchParams();
 const urlFilters=searchParams?defaultStoreFiltersFromSearchParams(searchParams):route.filters||{};
 const [bag,setBag]=useState<DefaultStoreBagLine[]>([]),[ready,setReady]=useState(false),[storage,setStorage]=useState(''),[drawer,setDrawer]=useState(false),[added,setAdded]=useState(''),[query,setQuery]=useState(route.filters?.query||''),[sort,setSort]=useState(route.filters?.sort||'featured'),[sizeFilter,setSizeFilter]=useState(route.filters?.size||''),[colourFilter,setColourFilter]=useState(route.filters?.colour||''),[budget,setBudget]=useState(route.filters?.budget||''),[removed,setRemoved]=useState<DefaultStoreBagLine|null>(null),[feedback,setFeedback]=useState(''),[basketError,setBasketError]=useState('');
 const [quickProduct,setQuickProduct]=useState<DefaultStoreProduct|null>(null);
 const quickDialog=useModalDialog(Boolean(quickProduct),()=>setQuickProduct(null));
 const bagTrigger=useRef<HTMLButtonElement>(null);
 const focusTarget=useRef<string|null>(null);
 useEffect(()=>{if(!focusTarget.current)return;const button=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-default-focus]')).reverse().find(item=>item.dataset.defaultFocus===focusTarget.current&&item.getClientRects().length>0);focusTarget.current=null;button?.focus({preventScroll:true});},[bag]);
 const dialog=useModalDialog(drawer,()=>setDrawer(false));
 useEffect(()=>{try{setBag(readDefaultStoreBag(JSON.parse(sessionStorage.getItem(DEFAULT_STORE_BAG_KEY)||'[]')));}catch{setStorage('Basket storage is unavailable. Keep this preview open to retain your selection.');}setReady(true);},[]);
 useEffect(()=>{if(!ready)return;try{sessionStorage.setItem(DEFAULT_STORE_BAG_KEY,JSON.stringify(bag));}catch{setStorage('Basket storage is unavailable. Keep this preview open to retain your selection.');}},[bag,ready]);
 useEffect(()=>{setDrawer(false);setAdded('');setQuickProduct(null);},[route.view,route.department,route.product]);
 const count=bag.reduce((sum,line)=>sum+line.qty,0),total=bag.reduce((sum,line)=>sum+(DEFAULT_STORE_SAMPLE_PRODUCTS.find(product=>product.id===line.productId)?.price||0)*line.qty,0);
 const filterScope=filterDefaultStoreProducts(DEFAULT_STORE_SAMPLE_PRODUCTS,route.department);
 const sizes=[...new Set(filterScope.flatMap(product=>product.sizes))],colours=[...new Set(filterScope.flatMap(product=>product.colours))];
 const products=filterDefaultStoreProducts(DEFAULT_STORE_SAMPLE_PRODUCTS,route.department,{query,sort,size:sizeFilter,colour:colourFilter,budget});
 const filtered=!!(query||sizeFilter||colourFilter||budget);
 const filters:DefaultStoreFilters={query,sort,size:sizeFilter,colour:colourFilter,budget};
 function restoreFilters(value:DefaultStoreFilters){setQuery(value.query||'');setSort(value.sort||'featured');setSizeFilter(value.size||'');setColourFilter(value.colour||'');setBudget(value.budget||'');}
 function updateFilter(field:keyof DefaultStoreFilters,value:string){const next={...filters,[field]:value};restoreFilters(next);if(route.view==='collection')window.history.replaceState(null,'',href('collection',route.department,undefined,next));}
 function clearFilters(){const next={sort};restoreFilters(next);if(route.view==='collection')window.history.replaceState(null,'',href('collection',route.department,undefined,next));}
 useEffect(()=>{restoreFilters(urlFilters);},[urlFilters.query,urlFilters.sort,urlFilters.size,urlFilters.colour,urlFilters.budget]);
 const selected=DEFAULT_STORE_SAMPLE_PRODUCTS.find(product=>product.id===route.product);
 function add(line:DefaultStoreBagLine){
  try {
   const next=addDefaultStoreLine(bag,line);
   const product=DEFAULT_STORE_SAMPLE_PRODUCTS.find(item=>item.id===line.productId);
   if(product && quickProduct) animateToBag(product.image,quickDialog.current?.querySelector('img') ?? null,bagTrigger.current);
   setBag(next);
   setQuickProduct(null);
   setAdded(product?.name||'Your selection');
   setStorage('');
  } catch(error) { setStorage(error instanceof Error?error.message:'Could not add your selection.'); }
 }
 function change(line:DefaultStoreBagLine,delta:number){const qty=line.qty+delta;if(qty<1||qty>10)return;setBag(current=>current.map(item=>bagKey(item)===bagKey(line)?{...item,qty}:item));setBasketError('');setFeedback(`Quantity updated to ${qty}.`);}
 function edit(line:DefaultStoreBagLine,size:string,colour:string){try{const updated=updateDefaultStoreVariant(bag,bagKey(line),size,colour);focusTarget.current=`edit:${bagKey({...line,size,colour})}`;setBag([...updated]);setFeedback('Size and colour updated. Matching selections have been combined.');setBasketError('');return undefined;}catch(error){return error instanceof Error?error.message:'Could not update these options.';}}
 function remove(line:DefaultStoreBagLine){setRemoved({...line});setBag(current=>current.filter(item=>bagKey(item)!==bagKey(line)));setFeedback('Item removed. You can undo your last removal.');setBasketError('');focusTarget.current='undo';}
 function undo(){if(!removed)return;try{setBag(addDefaultStoreLine(bag,removed));focusTarget.current=`edit:${bagKey(removed)}`;setFeedback('Your removed item has been restored.');setBasketError('');setRemoved(null);}catch(error){setBasketError(error instanceof Error?error.message:'Could not restore this item.');}}
 function basket(){return <>
 <p className={s.basketFeedback} role="status" aria-live="polite" aria-atomic="true">{feedback}</p>
 {removed&&<div className={s.undo}><p>Removed: {DEFAULT_STORE_SAMPLE_PRODUCTS.find(item=>item.id===removed.productId)?.name}<span>{removed.size} · {removed.colour} · Qty {removed.qty}</span></p><button className={s.secondary} data-default-focus="undo" onClick={undo}>Undo removal</button><button className={s.dismissUndo} aria-label="Dismiss removed item" onClick={()=>{setRemoved(null);setFeedback('');}}><ThemeIcon name="close"/></button></div>}
 {basketError&&<p role="alert" className={s.error}>{basketError}</p>}
 {!ready?<p role="status">Loading basket…</p>:!bag.length?<div className={s.empty}><h2>Your basket is empty.</h2><p>Find a piece you like, then choose its size and colour.</p><Link className={s.primary} href={href('collection')} onClick={()=>setDrawer(false)}>Explore the collection</Link></div>:<><div className={s.basketLines}>{bag.map(line=>{const product=DEFAULT_STORE_SAMPLE_PRODUCTS.find(item=>item.id===line.productId)!;return <DefaultStoreBasketItem key={bagKey(line)} line={line} product={product} productHref={href('product',route.department,product.id,filters)} onNavigate={()=>setDrawer(false)} onChange={delta=>change(line,delta)} onRemove={()=>remove(line)} onEdit={(size,colour)=>edit(line,size,colour)}/>;})}</div><div className={s.summary}><p>Preview subtotal <strong>{money(total)}</strong></p><p className={s.note}>Sample products only. Delivery, taxes and payment are unavailable in this demo.</p><button className={s.primary} disabled>Checkout unavailable in preview</button></div></>}{storage&&<p role="status">{storage}</p>}</>;}
 function cards(limit?:number,items=products){
  return <div className={s.grid}>{items.slice(0,limit).map(product=>(
   <article key={product.id} className={s.card}>
    <button type="button" className={s.cardPhoto} aria-label={`Quick shop ${product.name}`} aria-haspopup="dialog" onClick={()=>setQuickProduct(product)}>
     <Photo src={product.image} name={product.name}/>
    </button>
    <div>
     <p className={s.cardCategory}>{product.category}</p>
     <Link className={s.cardTitle} href={href('product',route.department,product.id,filters)}>{product.name}</Link>
     <p className={s.cardPrice}>{money(product.price)}</p>
     <button type="button" className={s.choose} aria-haspopup="dialog" onClick={()=>setQuickProduct(product)}>Choose size &amp; colour <ThemeIcon name="right"/></button>
    </div>
   </article>
  ))}</div>;
 }
 return <main className={s.shop}><div className={s.preview}>DEFAULT STORE · VERSION 1 <span>Design preview · GBP · No live checkout</span></div><header className={s.header}><Link className={s.brand} href={href('home')}>DEFAULT<span>STORE</span></Link><Link href={href('collection')}>Shop all</Link><button ref={bagTrigger} className={s.basketButton} onClick={()=>{setAdded('');setDrawer(true);}} aria-label={ready ? `Basket, ${count} ${count === 1 ? 'item' : 'items'}` : 'Basket, loading'}><ShoppingBag size={16} aria-hidden="true"/> <span>Bag</span><span className={s.bagCount}>{ready?count:'…'}</span></button></header><nav className={s.departments} aria-label="Shop departments">{DEFAULT_STORE_PILOT.departments.map(department=><Link key={department} aria-current={route.department===department?'page':undefined} href={href('collection',department,undefined,filters)}>{department}</Link>)}</nav>{storage&&<p role="alert" className={s.error} style={{padding:'12px 24px'}}>{storage}</p>}
 {route.view==='home'&&<>
 <DefaultStoreHeroFrame
  headingId="default-store-home-title"
  intro="Fashion for every generation. Find your everyday favourites."
  actions={<Link className={s.primary} href={href('collection')}>Find your next look <ThemeIcon name="external"/></Link>}
  collection={<>
   <Link className={s.heroMain} href={href('collection','Sportswear')}><Photo src={DEFAULT_STORE_SAMPLE_PRODUCTS.find(product=>product.category==='Sportswear')!.image} name="Sportswear style inspiration" priority/><span>Shop sportswear <ThemeIcon name="external"/></span></Link>
   <Link className={s.heroInset} href={href('collection','Women')}><Photo src="/demo-photos/denim.webp" name="Denim wardrobe inspiration"/><span>Shop women <ThemeIcon name="external"/></span></Link>
  </>}
 />
 <section className={`${s.section} ${s.homeProducts}`} aria-labelledby="default-store-home-products"><div className={s.sectionHeading}><div><h2 id="default-store-home-products">The current collection.</h2></div><Link className={s.textLink} href={href('collection')}>Explore all styles</Link></div>{cards(12,homeProducts)}</section>
 <section className={s.quickEdits} aria-label="Shop by style edit"><span>START WITH YOUR DAY</span><Link href={href('collection',undefined,undefined,{query:'Everyday'})}>{"Everyday essentials "}<ThemeIcon name="external"/></Link><Link href={href('collection',undefined,undefined,{query:'Occasion'})}>{"Something special "}<ThemeIcon name="external"/></Link><Link href={href('collection','Sportswear')}>{"On the move "}<ThemeIcon name="external"/></Link><Link href={href('collection','Kids')}>{"Little wardrobes "}<ThemeIcon name="external"/></Link></section>
 <section className={s.activeEdit} aria-labelledby="default-store-active-title"><div><p className={s.eyebrow}>THE ACTIVE EDIT / SPORTSWEAR & FOOTWEAR</p><h2 id="default-store-active-title">Less standing still.<br/><em>More you.</em></h2><p>From your first stretch to the walk home. Explore the sportier side of your wardrobe.</p><div className={s.heroActions}><Link className={s.primary} href={href('collection','Sportswear')}>{"Shop sportswear "}<ThemeIcon name="external"/></Link><Link className={s.textLink} href={href('collection','Footwear')}>{"Find your footwear "}<ThemeIcon name="right"/></Link></div></div><Link className={s.activePhoto} href={href('collection','Footwear')}><Photo src={DEFAULT_STORE_SAMPLE_PRODUCTS.find(product=>product.category==='Footwear')!.image} name="Running footwear style inspiration"/><span>{"MOVE IN YOUR OWN DIRECTION "}<ThemeIcon name="external"/></span></Link></section>
 </>}
 {route.view==='collection'&&<section className={`${s.section} ${s.collectionSection}`}><div className={s.collectionHeading}><div><h1>{route.department||'All fashion'}<span>.</span></h1></div></div><div className={s.tools}><label>Search<input value={query} maxLength={80} onChange={event=>updateFilter('query',event.target.value)} placeholder="Search clothing, sportswear and more"/></label><label>Sort<select value={sort} onChange={event=>updateFilter('sort',event.target.value)}><option value="featured">Collection order</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="name">Name</option></select></label><p role="status">{products.length} styles</p></div><details className={s.filters}><summary>Filters{filtered?' · filters active':''}</summary><div><label>Size<select value={sizeFilter} onChange={event=>updateFilter('size',event.target.value)}><option value="">All sizes</option>{sizes.map(value=><option key={value}>{value}</option>)}</select></label><label>Colour<select value={colourFilter} onChange={event=>updateFilter('colour',event.target.value)}><option value="">All colours</option>{colours.map(value=><option key={value}>{value}</option>)}</select></label><label>Budget<select value={budget} onChange={event=>updateFilter('budget',event.target.value)}><option value="">All prices</option><option value="under30">£30 or less</option><option value="under50">£50 or less</option></select></label>{filtered&&<button className={s.secondary} onClick={clearFilters}>Clear all filters</button>}</div></details>{filtered&&<div className={s.filterChips} aria-label="Active filters">{([{field:'query',value:query,label:`Search: ${query}`},{field:'size',value:sizeFilter,label:`Size: ${sizeFilter}`},{field:'colour',value:colourFilter,label:`Colour: ${colourFilter}`},{field:'budget',value:budget,label:budget==='under30'?'£30 or less':'£50 or less'}] as {field:keyof DefaultStoreFilters;value:string;label:string}[]).filter(item=>item.value).map(item=><button key={item.field} aria-label={`Remove ${item.label} filter`} onClick={()=>updateFilter(item.field,'')}>{item.label} <span aria-hidden="true"><ThemeIcon name="close"/></span></button>)}</div>}{products.length?cards():<div className={s.empty}><h2>No styles match this search.</h2><button className={s.secondary} onClick={clearFilters}>Clear all filters</button><Link href={href('collection')}>Browse all departments</Link></div>}</section>}
 {route.view==='product'&&(selected?<ProductDetail key={selected.id} product={selected} department={route.department} filters={filters} ready={ready} onAdd={add}/>:<section className={s.empty}><h1>Product not found.</h1><Link href={href('collection')}>Back to the collection</Link></section>)}
 {route.view==='product'&&selected&&<section className={s.section}><div className={s.sectionHeading}><div><p className={s.eyebrow}>KEEP EXPLORING</p><h2>More styles to explore.</h2></div><Link href={href('collection',selected.category)}>Shop {selected.category}{" "}<ThemeIcon name="external"/></Link></div>{cards(4,relatedDefaultStoreProducts(selected))}</section>}
 {route.view==='bag'&&<section className={`${s.section} ${s.fullBasket}`}><Link className={s.back} href={href('collection',route.department,undefined,filters)}><ThemeIcon name="left"/>{" Continue shopping"}</Link><h1>Your basket.</h1>{basket()}</section>}
 <footer className={s.footer}><div className={s.footerTop}><div><Link className={s.footerBrand} href={href('home')}>DEFAULT<span>EVERY KIND OF YOU.</span></Link><p>General fashion.<br/>Personal style.</p></div><nav aria-label="Footer departments"><h2>Find your fit</h2>{DEFAULT_STORE_PILOT.departments.map(department=><Link key={department} href={href('collection',department,undefined,filters)}>{department}</Link>)}</nav><div className={s.footerInfo}><h2>The Default Store preview</h2><Link href={href('collection')}>{"Explore the collection "}<ThemeIcon name="external"/></Link><Link href={href('bag',route.department,undefined,filters)}>{"Review your basket "}<ThemeIcon name="external"/></Link><Link href="/admin/pilots/default" target="_blank" rel="noopener noreferrer">{"About this pilot "}<ThemeIcon name="external"/></Link><p className={s.note}>Illustrative collection. Real stock, size measurements, delivery and returns will be confirmed before selling.</p></div></div><div className={s.footerBottom}><span>DEFAULT STORE / GENERAL FASHION</span><span>DESIGN PREVIEW · NO CHECKOUT</span></div></footer>
 {quickProduct&&(
   <div className={s.quickOverlay} onClick={()=>setQuickProduct(null)}>
    <section ref={quickDialog} role="dialog" aria-modal="true" aria-label={`Quick shop ${quickProduct.name}`} tabIndex={-1} className={s.quickShop} onClick={event=>event.stopPropagation()}>
     <button type="button" className={s.closeQuick} aria-label="Close quick shop" onClick={()=>setQuickProduct(null)}><ThemeIcon name="close"/></button>
     <ProductDetail quick key={quickProduct.id} product={quickProduct} filters={filters} ready={ready} onAdd={add}/>
     {storage&&<p role="alert" className={s.error}>{storage}</p>}
     <Link className={s.quickDetails} href={href('product',route.department,quickProduct.id,filters)}>View full product details</Link>
    </section>
   </div>
 )}
 {added&&<aside hidden={drawer} className={defaultStyles.basketConfirmation} aria-label="Basket update">
   <ThemeIcon name="check"/>
   <p role="status">{added} added to bag</p>
   <button type="button" onClick={()=>setDrawer(true)}>View bag</button>
   <button type="button" aria-label="Dismiss basket update" onClick={()=>setAdded('')}><ThemeIcon name="close"/></button>
 </aside>}
 {drawer&&<div className={s.overlay} onClick={()=>setDrawer(false)}><section ref={dialog} role="dialog" aria-modal="true" aria-label="Your default store basket" tabIndex={-1} className={s.drawer} onClick={event=>event.stopPropagation()}><header><h2>Your basket</h2><button aria-label="Close basket" onClick={()=>setDrawer(false)}>Close <ThemeIcon name="close"/></button></header>{basket()}<div className={s.drawerActions}><Link className={s.primary} href={href('bag',route.department,undefined,filters)} onClick={()=>setDrawer(false)}>Review full basket ({count})</Link><button className={s.secondary} onClick={()=>setDrawer(false)}>Continue shopping</button></div></section></div>}
 </main>;
}
