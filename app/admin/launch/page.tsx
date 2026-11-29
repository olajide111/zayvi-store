'use client';
import Link from 'next/link';
import SetupAppearance from '@/components/themes/SetupAppearance';
import StoreThemePicker from '@/components/themes/StoreThemePicker';
import {type ThemeAppearance} from '@/lib/theme-appearance';
import {useEffect,useState} from 'react';
import {ALL_STUDIO_THEMES} from '@/lib/theme-registry';
import {validateStoreSetup,type StoreSetup} from '@/lib/store-setup';
import AdminPageHeading from '@/components/admin/AdminPageHeading';
export default function LaunchSetup(){
 const [profile,setProfile]=useState<StoreSetup|null>(null),[notice,setNotice]=useState('Loading saved setup…'),[saving,setSaving]=useState(false),[retry,setRetry]=useState(0),[loading,setLoading]=useState(true);
 useEffect(()=>{
  const abort=new AbortController();
  setLoading(true);setNotice('Loading saved setup…');
  const timer=setTimeout(()=>{abort.abort();setLoading(false);setNotice('Setup took too long to load. Retry to load your saved choices.');},15000);
  fetch('/api/admin/store-setup',{cache:'no-store',signal:abort.signal}).then(async r=>{
   const data=await r.json();if(!r.ok)throw new Error(data.error||'Setup unavailable.');
   if(abort.signal.aborted)return;
   if(data.profile?.name){setProfile(data.profile);setNotice('');}else{setProfile(null);setNotice('Start by saving your business details.');}
  }).catch(error=>{if(!abort.signal.aborted)setNotice(error instanceof Error?error.message:'Setup unavailable. Check System Readiness.');}).finally(()=>{clearTimeout(timer);if(!abort.signal.aborted)setLoading(false);});
  return()=>{clearTimeout(timer);abort.abort();};
 },[retry]);
 async function saveTheme(themeId:string){if(!profile||saving||loading)return;setSaving(true);try{const r=await fetch('/api/admin/store-setup',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({...profile,themeId,appearance:themeId===profile.themeId?profile.appearance:undefined})});if(!r.ok){const data=await r.json();throw new Error(data.error||'Theme preference could not save.');}setProfile(validateStoreSetup({...profile,themeId,appearance:themeId===profile.themeId?profile.appearance:undefined}));setNotice('Theme preference saved to your store. It has not changed the customer storefront.');}catch(error){setNotice(error instanceof Error?error.message:'Theme preference could not save. Try again.');}finally{setSaving(false);}}
 async function saveAppearance(appearance:ThemeAppearance){if(!profile)return;setSaving(true);try{const r=await fetch('/api/admin/store-setup',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({...profile,appearance})});if(!r.ok){const d=await r.json();throw new Error(d.error||'Could not save appearance.');}setProfile({...profile,appearance});setNotice('Colours and font saved to your store setup. Theme activation is still pending.');}finally{setSaving(false);}}
 const theme=ALL_STUDIO_THEMES.find(t=>t.id===profile?.themeId);
 const steps=[['Business details','Save your store name, business category and design preference.','/admin/get-started'],['Products and prices','Add products and explicit prices for each selling country.','/admin/products'],['Selling countries','Choose your default country and enabled markets.','/admin/markets'],['Pages and policies','Write and publish customer pages for your markets.','/admin/content'],['Social profiles','Optional: link the profiles shown in your footer.','/admin/settings/social-links'],['Delivery','Review shipping and fulfilment configuration.','/admin/shipping'],['Payment testing','Review provider connections and test checkout.','/admin/payments'],['Technical checks','Check deployed database and API readiness.','/admin/system-readiness']];
 return <main className="min-h-screen bg-[#f2f5f1]"><AdminPageHeading section="Setup" title="Set up your store" description="Work through your store setup, then review the remaining launch requirements."/><div className="mx-auto max-w-5xl space-y-5 p-5">
 <p role="status">{notice}</p>{!loading&&!profile&&<div className="flex flex-wrap gap-4"><button type="button" className="min-h-11 underline" onClick={()=>setRetry(v=>v+1)}>Retry loading setup</button><Link className="inline-flex min-h-11 items-center underline" href="/admin/get-started">Save business details</Link><Link className="inline-flex min-h-11 items-center underline" href="/admin/system-readiness">Check System Readiness</Link></div>}
 <section className="rounded-2xl border bg-white p-5">
  <h2 className="text-xl font-semibold">Choose your storefront design</h2>
  <p className="my-3">Start with Default Store or save another design for your business. Publish a reviewed version to change what customers see in Preview.</p>
  <StoreThemePicker profile={profile} disabled={saving||loading} onChange={themeId=>void saveTheme(themeId)}/>
  {profile&&theme&&<SetupAppearance key={theme.id} theme={theme} brand={profile.name} initial={profile.appearance} onSave={saveAppearance} disabled={saving||loading}/>}
 </section>
 <Link href="/admin/themes/releases" className="inline-flex min-h-11 items-center underline">Review saved theme releases and rollback</Link><ol className="grid gap-3 sm:grid-cols-2">{steps.map(([title,description,href],i)=><li key={href} className="rounded-2xl border bg-white p-5"><h2 className="font-semibold">{i+1}. {title}</h2><p className="my-2 text-sm">{description}</p><Link href={href} className="inline-flex min-h-11 items-center font-semibold underline">Open {title.toLowerCase()}</Link></li>)}</ol>
 <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5"><h2 className="text-lg font-semibold">Launch is not available yet</h2><p className="mt-2">Store-backed design drafts, real catalogue and content integration for every theme, safe activation and rollback, and seller permissions must be completed before publishing a themed store. Payment testing and infrastructure readiness do not clear these requirements.</p><p className="mt-2">Your current customer storefront remains available. This setup does not enable live payments or publish a theme.</p></section>
 </div></main>;
}
