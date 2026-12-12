import Link from 'next/link';
import AdminPageHeading from '@/components/admin/AdminPageHeading';
import HammyTestCheckout from './HammyTestCheckout';

export default function HammyTestCheckoutPage(){
 return <main className="min-h-screen bg-[#f7f8fb]"><AdminPageHeading section="My Store — Hammy" title="Staff test checkout" description="One UK Square Sandbox payment, then one Printful draft. Staff only."/><div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6"><Link href="/admin/pilots/hammy" className="inline-flex min-h-11 items-center text-sm underline">← Hammy workspace</Link>
 {process.env.VERCEL_ENV==='production'?<p className="rounded-xl border bg-white p-5 text-sm">The test checkout is not available in production.</p>:<HammyTestCheckout/>}</div></main>;
}
