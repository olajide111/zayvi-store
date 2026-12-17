import Link from "next/link";
import { redirect } from "next/navigation";
import { hammyMerchantCataloguePath, isHammyMerchantStore } from "@/lib/hammy-merchant-catalogue";
import { merchantWorkspaceSignIn } from "@/lib/merchant-workspace-resume";
import { getMerchantPreviewSession } from "../../../merchant-session";
import styles from "../../../../platform.module.css";

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const cataloguePath = "/platform/app/workspace/catalogue";

export default async function HammyMerchantCataloguePage() {
  const session = await getMerchantPreviewSession();
  if (!session?.token) redirect(merchantWorkspaceSignIn(hammyMerchantCataloguePath));
  const store = await session.runtime.readStore(session.token).catch(() => null);
  if (!store) redirect(merchantWorkspaceSignIn(hammyMerchantCataloguePath));

  if (!isHammyMerchantStore(store)) redirect(cataloguePath);

  const catalogue = await session.runtime.firstProduct.readHammy(session.token).catch(() => null);

  return (
    <main className={styles.innerPage}>
      <Link className={styles.textLink} href={cataloguePath}>Back to your catalogue</Link>
      <h1>Hammy catalogue<span>.</span></h1>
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
    </main>
  );
}
