"use client";

import { useEffect, useState } from "react";
import { photoSource, PHOTO_SOURCE_LABEL, supplierPhotoFor } from "@/lib/discovery/supplier-photo";

/**
 * Under the image box of the product edit form. Finds the supplier photo saved when this product was
 * approved from Product discovery, so it can be put in the image box in one click. The original link is
 * always kept, so you can switch back after editing. Nothing is saved until you save the product form.
 */
export default function SupplierPhotoPanel({
  productName,
  current,
  onUse,
}: {
  productName: string;
  current: string;
  onUse: (url: string) => void;
}) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "done" | "failed">("loading");
  const [copying, setCopying] = useState(false);
  const [copyError, setCopyError] = useState("");

  async function useCopy(url: string) {
    setCopying(true);
    setCopyError("");
    try {
      const response = await fetch("/api/admin/product-images/from-supplier", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || typeof payload?.url !== "string") {
        throw new Error(payload?.error || "Could not copy the supplier photo.");
      }
      onUse(payload.url);
    } catch (err) {
      setCopyError(err instanceof Error ? err.message : "Could not copy the supplier photo.");
    } finally {
      setCopying(false);
    }
  }

  useEffect(() => {
    let live = true;
    setState("loading");
    fetch("/api/admin/discovery/candidates?status=approved", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("load"))))
      .then((payload) => {
        if (!live) return;
        setPhoto(supplierPhotoFor(productName, payload?.candidates));
        setState("done");
      })
      .catch(() => {
        if (live) setState("failed");
      });
    return () => {
      live = false;
    };
  }, [productName]);

  const source = (
    <p className="text-xs font-semibold text-[#215241]">Photo source: {PHOTO_SOURCE_LABEL[photoSource(current, photo)]}</p>
  );
  if (state === "loading") return <div>{source}<p className="text-xs text-[#52635b]">Looking for the supplier photo…</p></div>;
  if (state === "failed") return <div>{source}<p className="text-xs text-[#52635b]">Could not look up the supplier photo just now.</p></div>;
  if (!photo) {
    return (
      <div>
        {source}
        <p className="text-xs text-[#52635b]">
          No supplier photo found for this name. Upload your own in Product images and paste its link above.
        </p>
      </div>
    );
  }
  const using = photoSource(current, photo) === "supplier";
  const hasCopy = photoSource(current, photo) === "own";
  return (
    <div>
    {source}
    <div className="mt-1 flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white p-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo} alt="Original supplier photo" className="h-16 w-16 rounded-lg object-cover" />
      <div className="min-w-[12rem] flex-1 text-xs text-[#52635b]">
        <div className="font-semibold text-[#215241]">Original supplier photo</div>
        {using
          ? "The catalogue will not keep this link. Click the button to copy it into Zayvi storage."
          : "Copies the photo into Zayvi storage and puts the new link in the image box. The original stays here."}
        {copyError && <div className="font-semibold text-red-700" role="alert">{copyError}</div>}
        <div>Only use it if you hold the supplier&apos;s written permission.</div>
      </div>
      <button
        type="button"
        disabled={copying}
        onClick={() => void useCopy(photo)}
        className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40"
      >
        {copying ? "Copying…" : hasCopy || using ? "Copy supplier photo again" : "Use supplier photo"}
      </button>
    </div>
    </div>
  );
}
