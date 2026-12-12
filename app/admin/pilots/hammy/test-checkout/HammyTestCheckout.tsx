'use client';
import {useEffect,useState} from 'react';
import {HAMMY_PRINT_PRODUCTS} from '@/lib/hammy-pilot';
import {buildHammyTestOrder,HAMMY_TEST_MAX_QUANTITY} from '@/lib/hammy-test-checkout';
import {buildHammyCatalogueSeed} from '@/lib/hammy-store-catalogue';

type Readiness={supplier:{name?:string;marketCode?:string;verificationStatus?:string};ready:boolean;products:{productId:string;hasOffer:boolean}[]};
const seed=buildHammyCatalogueSeed().products;
const field='mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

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
 const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);

 async function loadReadiness(){const r=await fetch('/api/admin/hammy/printful-offers',{cache:'no-store'});setReady(r.ok?await r.json():null);if(!r.ok)setMessage((await r.json().catch(()=>({}))).error??'Could not check Printful readiness.');}
 useEffect(()=>{loadReadiness();fetch('/api/storefront/delivery?market=GB',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(q=>setShipping(q&&Number.isSafeInteger(q.shippingMinor)?q.shippingMinor:null)).catch(()=>setShipping(null));},[]);

 function pick(id:string){const next=seed.find(p=>p.productId===id)!;setProductId(id);setColour(next.colours[0]);setSize(next.sizes[0]);}
 async function recordOffers(){setBusy(true);setMessage('');const r=await fetch('/api/admin/hammy/printful-offers',{method:'POST'});const data=await r.json().catch(()=>({}));setMessage(r.ok?'Printful offers recorded for the five Hammy products.':data.error??'Could not record the offers.');await loadReadiness();setBusy(false);}

 async function pay(event:React.FormEvent){
  event.preventDefault();setMessage('');
  const built=buildHammyTestOrder({productId,colour,size,quantity,customerName:name,customerEmail:email,address,shippingMinor:shipping??-1,idempotencyKey:'hammy-test-'+crypto.randomUUID()});
  if(!built.ok){setMessage(built.error);return;}
  setBusy(true);
  try{
   const created=await fetch('/api/storefront/orders',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(built.body)});
   const order=await created.json().catch(()=>({}));
   if(!created.ok||!order?.order?.orderNumber){setMessage(order.error??'Could not save the Hammy test order.');setBusy(false);return;}
   const square=await fetch('/api/storefront/checkout/square',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderNumber:order.order.orderNumber})});
   const link=await square.json().catch(()=>({}));
   if(!square.ok||typeof link.checkoutUrl!=='string'){setMessage((link.error??'Could not open Square.')+' The draft order '+order.order.orderNumber+' was saved and unpaid.');setBusy(false);return;}
   window.location.assign(link.checkoutUrl);
  }catch{setMessage('Something went wrong. Nothing was charged.');setBusy(false);}
 }

 const unit=HAMMY_PRINT_PRODUCTS.find(p=>p.id===productId)?.price??0;
 const total=shipping===null?null:unit*quantity+shipping/100;
 return <>
  <section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">1. Printful is ready for allocation</h2>
   <p className="mt-2 text-sm leading-6 text-slate-600">The allocation planner only picks a Printful supplier that is verified for the UK and has an offer for each Hammy product.</p>
   {ready?<ul className="mt-3 space-y-1 text-sm"><li>Supplier: {ready.supplier.name} · {ready.supplier.marketCode} · {ready.supplier.verificationStatus}</li>{ready.products.map(p=><li key={p.productId}>{p.productId.replace('hammy-print-','')}: {p.hasOffer?'offer recorded':'no offer yet'}</li>)}</ul>:<p className="mt-3 text-sm">Checking…</p>}
   {ready&&ready.supplier.verificationStatus!=='verified'&&<p className="mt-3 text-sm font-medium">Printful is not marked verified. Verify it on the Suppliers page before the paid order can be allocated.</p>}
   {ready&&!ready.products.every(p=>p.hasOffer)&&<button type="button" disabled={busy} onClick={recordOffers} className="mt-3 min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold">Record Printful offers for Hammy</button>}
   {ready?.ready&&<p className="mt-3 text-sm font-medium">Ready.</p>}</section>
  <form onSubmit={pay} className="space-y-4 rounded-xl border bg-white p-5"><h2 className="font-semibold">2. Place the test order</h2>
   <p className="text-sm leading-6 text-slate-600">Hammy’s own catalogue, UK only. Pay with a Square Sandbox test card. No real money moves. Use an address you are happy to send to Printful as a draft.</p>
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
   <p className="text-sm">Total: {total===null?'delivery fee not loaded':`£${total.toFixed(2)} (includes £${((shipping??0)/100).toFixed(2)} delivery)`}</p>
   <button disabled={busy||shipping===null} className="min-h-12 rounded-lg bg-[#2846c8] px-5 text-sm font-semibold text-white disabled:opacity-50">Save order and open Square</button>
   {message&&<p role="status" className="text-sm font-medium">{message}</p>}
  </form>
  <section className="rounded-xl border bg-white p-5"><h2 className="font-semibold">3. After Square says paid</h2><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6"><li>Open the order in Orders and generate its fulfilment plan.</li><li>On the Printful allocation, press Create Printful draft once. It stays a draft: nothing is confirmed, paid or published.</li><li>Check the draft in Printful, then delete it there unless Ola approves a paid sample.</li></ol></section>
 </>;
}
