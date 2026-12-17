import Link from "next/link";
import type { HammyMerchantCatalogue } from "@/lib/hammy-merchant-catalogue";
import { hammyDescriptionLimit } from "@/lib/hammy-merchant-listing-edit";
import { HAMMY_PRINT_PRODUCTS } from "@/lib/hammy-pilot";
import { saveHammyListing } from "./hammy-actions";
import styles from "../../../platform.module.css";
import workspace from "../workspace.module.css";

const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const messages = {
  saved: "Changes saved. You can now check your buyer preview.",
  invalid: "Enter a valid UK price and a description of up to 1,000 characters.",
  conflict: "This listing changed since you opened it. Review the latest details and save again.",
  unavailable: "The listing could not be saved. Reopen Catalogue and try again.",
};

export default function HammyListingEditor({ catalogue, result }: {
  catalogue: HammyMerchantCatalogue | null;
  result?: string;
}) {
  const feedback = result && Object.hasOwn(messages, result) ? messages[result as keyof typeof messages] : undefined;
  return (
    <section id="hammy-listings" className={`${styles.onboardingForm} ${workspace.catalogueCard}`} aria-labelledby="hammy-listings-heading">
      <div className={workspace.catalogueActions}>
        <Link className={workspace.secondaryButton} href="/platform/app/workspace/preview?market=GB">Open UK buyer preview</Link>
      </div>
      <h2 id="hammy-listings-heading">Existing Hammy listings</h2>
      <p>Update the descriptions, prices and variants shown in your private UK buyer preview.</p>
      {feedback && <p role={result === "saved" ? "status" : "alert"}>{feedback}</p>}
      {catalogue === null ? <p role="status">Hammy’s listings are temporarily unavailable.</p>
        : catalogue.listings.length === 0 ? <p>There are no existing UK listings for this store.</p>
        : <ul className="mt-5 grid gap-3">
          {catalogue.listings.map(listing => {
            const { id, details } = listing;
            const original = HAMMY_PRINT_PRODUCTS.find(product => product.id === details?.productSlug);
            return <li key={id} id={`hammy-${id}`} className="rounded-xl border border-[#dbe5dd] p-4">
              <h3 className="font-semibold">{listing.name}</h3>
              <p className="text-sm">
                {listing.sku && <><span>SKU {listing.sku}</span> · </>}
                {listing.ukPrice === null ? "No UK price saved" : gbp.format(Number(listing.ukPrice))}
                {details && <> · {details.variants.filter(variant => variant.available).length} of {details.variants.length} variants visible</>}
              </p>
              {details && listing.status !== "archived" ? <details className="mt-3">
                <summary className="cursor-pointer font-semibold">Edit {listing.name}</summary>
                <form action={saveHammyListing} className="mt-4 grid gap-4">
                  <input type="hidden" name="listingId" value={id} />
                  <input type="hidden" name="revision" value={details.revision ?? ""} />
                  <label className="grid gap-1">
                    Description
                    <textarea className="w-full rounded-lg border border-[#bacbbf] p-3" name="description" rows={3}
                      maxLength={hammyDescriptionLimit} defaultValue={details.description ?? original?.description ?? ""} />
                  </label>
                  <label className="grid max-w-52 gap-1">
                    UK preview price (£)
                    <input className="rounded-lg border border-[#bacbbf] p-3" type="number" inputMode="decimal" name="price"
                      min="0.01" max="1000" step="0.01" required
                      defaultValue={listing.ukPrice === null ? "" : Number(listing.ukPrice).toFixed(2)} />
                  </label>
                  <fieldset className="min-w-0">
                    <legend className="font-semibold">Hide variants in buyer preview</legend>
                    {details.variants.length === 0 ? <p>No mapped variants are available.</p> :
                      <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {details.variants.map(variant => (
                          <label key={variant.sku} className="flex items-start gap-2 rounded-lg border border-[#dbe5dd] p-2 text-sm">
                            <input type="checkbox" name="disabledSku" value={variant.sku}
                              defaultChecked={!variant.available} className="mt-1 shrink-0" />
                            <span>{variant.colour} · {variant.size}<small className="block">{variant.sku}</small></span>
                          </label>
                        ))}
                      </div>}
                  </fieldset>
                  <div><button className={workspace.primaryButton}>Save preview changes</button></div>
                </form>
              </details> : <p className="text-sm">{listing.status === "archived" ? "Archived" : "Editing unavailable"}</p>}
            </li>;
          })}
        </ul>}
    </section>
  );
}
