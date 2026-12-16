'use client';
import {useEffect,useRef,useState} from 'react';
import {HAMMY_PRINT_PRODUCTS} from '@/lib/hammy-pilot';
import {buildHammyTestOrder,HAMMY_TEST_MAX_QUANTITY} from '@/lib/hammy-test-checkout';
import {buildHammyCatalogueSeed} from '@/lib/hammy-store-catalogue';

type Readiness={supplier:{name?:string;marketCode?:string;verificationStatus?:string};ready:boolean;products:{productId:string;hasOffer:boolean}[]};
const seed=buildHammyCatalogueSeed().products;
const field='mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';
const gbp=new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'});

export default function HammyTestCheckout(){
 const [productId,setProductId]=useState(seed[0].productId);
 const product=seed.find(p=>p.productId===productId)!;
 const [colour,setColour]=useState(product.colours[0]);
 const [size,setSize]=useState(product.sizes[0]);
 const [quantity,setQuantity]=useState(1);
 const [name,setName]=useState('');const [email,setEmail]=useState('');
 const [address,setAddress]=useState({line1:'',line2:'',city:'',region:'',postcode:''});
 const [shipping,setShipping]=useState<number|null>(null);
 const [ready,setReady]=useState<Readiness|null>(null);
 const [readinessError,setReadinessError]=useState('');
 const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 const attempt=useRef<{key:string;quote:string}|null>(null);

 async function loadReadiness(){
  setReadinessError('');
  try{
   const response=await fetch('/api/admin/hammy/printful-offers',{cache:'no-store'});
   const data=await response.json();
   if(!response.ok){setReady(null);setReadinessError(data.error??'Could not check Printful readiness.');return;}
   setReady(data);
  }catch{setReady(null);setReadinessError('Could not check Printful readiness.');}
 }
 useEffect(()=>{loadReadiness();fetch('/api/storefront/delivery?market=GB',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(q=>setShipping(q&&Number.isSafeInteger(q.shippingMinor)?q.shippingMinor:null)).catch(()=>setShipping(null));},[]);

 function pick(id:string){const next=seed.find(p=>p.productId===id)!;setProductId(id);setColour(next.colours[0]);setSize(next.sizes[0]);}
 async function recordOffers(){
  setBusy(true);setMessage('');
  try{
   const response=await fetch('/api/admin/hammy/printful-offers',{method:'POST'});
   const data=await response.json().catch(()=>({}));
   setMessage(response.ok?'Printful offers recorded for the five Hammy products.':data.error??'Could not record the offers.');
   await loadReadiness();
  }catch{setMessage('Could not confirm the offer update. Check the supplier before retrying.');}
  finally{setBusy(false);}
 }

 async function pay(event:React.FormEvent){
  event.preventDefault();setMessage('');
  const built=buildHammyTestOrder({productId,colour,size,quantity,customerName:name,customerEmail:email,address,shippingMinor:shipping??-1,idempotencyKey:''});
  if(!built.ok){setMessage(built.error);return;}
  const quote=JSON.stringify(built.body);
  if(attempt.current?.quote!==quote) attempt.current={quote,key:'hammy-test-'+crypto.randomUUID()};
  setBusy(true);
  try{
   const created=await fetch('/api/storefront/orders',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...built.body,idempotencyKey:attempt.current.key})});
   const order=await created.json().catch(()=>({}));
   if(!created.ok||!order?.order?.orderNumber){setMessage(order.error??'Could not save the Hammy test order.');setBusy(false);return;}
   const square=await fetch('/api/storefront/checkout/square',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderNumber:order.order.orderNumber})});
   const link=await square.json().catch(()=>({}));
   if(!square.ok||typeof link.checkoutUrl!=='string'){setMessage((link.error??'Could not open Square.')+' The draft order '+order.order.orderNumber+' was saved and unpaid.');setBusy(false);return;}
   window.location.assign(link.checkoutUrl);
  }catch{setMessage('Could not open Square. Retry with the same details to continue this test order.');setBusy(false);}
 }

 const unit=HAMMY_PRINT_PRODUCTS.find(p=>p.id===productId)?.price??0;
 const subtotal=unit*quantity;
 const total=shipping===null?null:subtotal+shipping/100;
 const missingOffers=ready?.products.filter(item=>!item.hasOffer).length;
 return <>
  <section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Printful fulfilment readiness</h2>
   {readinessError ? <p role="status" className="mt-2 text-sm">{readinessError}</p> : ready ? (
    <>
     <p className="mt-2 text-sm leading-6 text-slate-600">{ready.ready?'Printful is ready for a UK draft order.':'Resolve the supplier checks before creating a Printful draft. You can still test Square Sandbox on its own.'}</p>
     <details className="mt-3 text-sm"><summary className="cursor-pointer font-medium">{missingOffers ? `${missingOffers} products need supplier offers` : 'View supplier and product checks'}</summary>
      <ul className="mt-3 space-y-1"><li>Supplier: {ready.supplier.name} · {ready.supplier.marketCode} · {ready.supplier.verificationStatus?.replaceAll('_',' ')}</li>{ready.products.map(p=><li key={p.productId}>{seed.find(item=>item.productId===p.productId)?.name??p.productId}: {p.hasOffer?'Offer recorded':'Offer needed'}</li>)}</ul>
      {ready.supplier.verificationStatus!=='verified'&&<p className="mt-3 font-medium">Review Printful’s verification on the Suppliers page before testing fulfilment.</p>}
      {Boolean(missingOffers)&&<button type="button" disabled={busy} onClick={recordOffers} className="mt-3 min-h-11 rounded-lg border border-slate-300 px-4 font-semibold">Record Printful offers for Hammy</button>}
     </details>
    </>
   ) : <p className="mt-2 text-sm">Checking supplier and offers…</p>}
  </section>
  <form onSubmit={pay} className="space-y-4 rounded-xl border bg-white p-5"><h2 className="font-semibold">Create a UK test order</h2>
   <p className="text-sm leading-6 text-slate-600">Choose a product and enter a UK test delivery address. Square Sandbox simulates payment without moving money.</p>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="text-sm">Product<select className={field} value={productId} onChange={e=>pick(e.target.value)}>{seed.map(p=><option key={p.productId} value={p.productId}>{p.name}</option>)}</select></label>
    <label className="text-sm">Quantity<select className={field} value={quantity} onChange={e=>setQuantity(Number(e.target.value))}>{Array.from({length:HAMMY_TEST_MAX_QUANTITY},(_,i)=>i+1).map(n=><option key={n}>{n}</option>)}</select></label>
    <label className="text-sm">Colour<select className={field} value={colour} onChange={e=>setColour(e.target.value)}>{product.colours.map(c=><option key={c}>{c}</option>)}</select></label>
    <label className="text-sm">Size<select className={field} value={size} onChange={e=>setSize(e.target.value)}>{product.sizes.map(c=><option key={c}>{c}</option>)}</select></label>
    <label className="text-sm">Name<input className={field} value={name} onChange={e=>setName(e.target.value)} autoComplete="name"/></label>
    <label className="text-sm">Email<input className={field} type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></label>
    <label className="text-sm sm:col-span-2">Address line 1<input className={field} value={address.line1} onChange={e=>setAddress({...address,line1:e.target.value})}/></label>
    <label className="text-sm sm:col-span-2">Address line 2 (optional)<input className={field} value={address.line2} onChange={e=>setAddress({...address,line2:e.target.value})}/></label>
    <label className="text-sm">Town or city<input className={field} value={address.city} onChange={e=>setAddress({...address,city:e.target.value})}/></label>
    <label className="text-sm">County (optional)<input className={field} value={address.region} onChange={e=>setAddress({...address,region:e.target.value})}/></label>
    <label className="text-sm">Postcode<input className={field} value={address.postcode} onChange={e=>setAddress({...address,postcode:e.target.value})}/></label>
   </div>
   <dl className="space-y-2 rounded-lg bg-slate-50 p-4 text-sm" aria-label="Order summary">
    <div className="flex justify-between gap-3"><dt>Subtotal</dt><dd>{gbp.format(subtotal)}</dd></div>
    <div className="flex justify-between gap-3"><dt>UK delivery</dt><dd>{shipping===null?'Unavailable':gbp.format(shipping/100)}</dd></div>
    <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 font-semibold"><dt>Test total</dt><dd>{total===null?'Awaiting delivery quote':gbp.format(total)}</dd></div>
   </dl>
   <button disabled={busy||shipping===null} className="min-h-12 rounded-lg bg-[#2846c8] px-5 text-sm font-semibold text-white disabled:opacity-50">Save test order and open Square</button>
   {message&&<p role="status" className="text-sm font-medium">{message}</p>}
  </form>
  <section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Verify the order after payment</h2><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6"><li>Find the paid test order in Orders.</li><li>When the supplier checks pass, generate the fulfilment plan and create a Printful draft.</li><li>Review and remove the draft in Printful after the test.</li></ol></section>
 </>;
}
