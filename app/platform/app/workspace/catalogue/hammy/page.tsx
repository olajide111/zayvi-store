import Link from "next/link";
import { redirect } from "next/navigation";
import { hammyMerchantCataloguePath, isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { merchantWorkspaceSignIn } from "@/lib/merchant-workspace-resume";
import { MERCHANT_SIGN_IN_LOGOUT } from "@/lib/owner-auth-http";
import { getMerchantPreviewSession } from "../../../merchant-session";
import MerchantAccountAction from "../../../onboarding/MerchantAccountAction";
import styles from "../../../../platform.module.css";
import workspace from "../../workspace.module.css";

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const cataloguePath = "/platform/app/workspace/catalogue";

export default async function HammyMerchantCataloguePage() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect(merchantWorkspaceSignIn(hammyMerchantCataloguePath));
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect(merchantWorkspaceSignIn(hammyMerchantCataloguePath));

  const isHammy = isHammyMerchantStore(store);
  const catalogue = isHammy ? await session.runtime.firstProduct.readHammy(session.token).catch(() => null) : null;

  return (
    <main className={styles.innerPage}>
      <Link className={styles.textLink} href={cataloguePath}>Back to your catalogue</Link>
      <h1>Hammy catalogue<span>.</span></h1>
      {!isHammy ? (
        <section className={styles.onboardingForm} aria-labelledby="hammy-account-required">
          <h2 id="hammy-account-required">Hammy merchant sign-in required</h2>
          <p>You’re currently signed in to {store.name}. Ask Platform Admin to link the verified Hammy owner account to the existing Hammy store.</p>
          <div className={styles.actions}>
            <Link className={workspace.secondaryButton} href={cataloguePath}>Open {store.name} catalogue</Link>
            <MerchantAccountAction action={MERCHANT_SIGN_IN_LOGOUT} label="Sign out to switch accounts" pendingLabel="Signing out…" />
          </div>
        </section>
      ) : (
        <section className={styles.onboardingForm} aria-labelledby="hammy-stored-products">
          <h2 id="hammy-stored-products">Existing UK listings</h2>
          <p>Review the stored products and prices from Hammy’s original catalogue.</p>
          {catalogue === null ? (
            <p role="status">The Preview backend did not return Hammy’s catalogue. Reopen this page to check again.</p>
          ) : catalogue.total === 0 ? (
            <p role="status">The store has no existing listings in the Preview database.</p>
          ) : (
            <>
              <p>Showing {catalogue.listings.length} of {catalogue.total} listings.</p>
              <ul className="my-4 grid gap-3">
                {catalogue.listings.map(listing => (
                  <li key={listing.id} className="rounded-xl border border-[#dbe5dd] bg-white p-4">
                    <h3 className="font-semibold">{listing.name}</h3>
                    {listing.sku && <p className="text-sm">{listing.sku}</p>}
                    <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                      <div><dt>UK price</dt><dd>{listing.ukPrice === null ? "No price saved" : gbp.format(Number(listing.ukPrice))}</dd></div>
                      <div><dt>Active variants</dt><dd>{listing.activeVariants}</dd></div>
                      <div><dt>Listing</dt><dd className="capitalize">{listing.status}</dd></div>
                      {listing.publication && <div><dt>Database publication</dt><dd className="capitalize">{listing.publication.replaceAll("_", " ")}</dd></div>}
                    </dl>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </main>
  );
}
