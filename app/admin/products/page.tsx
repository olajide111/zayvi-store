"use client";

import Link from "next/link";
import AdminPageHeading, { adminAction, adminPrimaryAction } from "@/components/admin/AdminPageHeading";

import CjCostWatchPanel from "@/components/admin/CjCostWatchPanel";
import ProductProfitPanel from "@/components/admin/ProductProfitPanel";
import SupplierPhotoPanel from "@/components/admin/SupplierPhotoPanel";
import { photoSource, PHOTO_SOURCE_LABEL } from "@/lib/discovery/supplier-photo";
import { feedBlockers } from "@/lib/seo/feed";
import { loadSavedCostSettings } from "@/lib/discovery/cost-settings-storage";
import type { MarketCostSettings } from "@/lib/discovery/cost-settings";
import { useEffect, useMemo, useRef, useState } from "react";

type Product = {
  id: string;
  name: string;
  image: string;
  images?: string[];
  price: number;
  category: string;
  desc: string;
  badge?: string;
  status: "draft" | "active" | "paused" | "archived";
  lifecycleStatus?: string;
  availabilityStatus?: string;
  marketCode?: string | null;
  currency?: string | null;
  canonicalCode?: string;
  publicationStatus:
    | "not_listed"
    | "pending_review"
    | "published"
    | "held"
    | "rejected"
    | "withdrawn";
};

type ProductsResponse = {
  productGalleryVersion?: number;
  total: number;
  categories: string[];
  products: Product[];
};

type ProductForm = {
  name: string;
  category: string;
  price: string;
  image: string;
  gallery: string;
  imageEvidence: string;
  galleryNotes: Record<string, string>;
  desc: string;
  status: Product["status"];
  publicationStatus: Product["publicationStatus"];
};

const emptyForm: ProductForm = {
  name: "",
  category: "Travel",
  price: "",
  image: "",
  gallery: "",
  imageEvidence: "",
  galleryNotes: {},
  desc: "",
  status: "active",
  publicationStatus: "pending_review",
};

/** Gallery links in the box that are not already showing on the product, so each can take its own source note. */
function newGalleryUrls(gallery: string, shown: string[] | undefined): string[] {
  const seen = new Set<string>();
  for (const line of gallery.split(/\r?\n/)) {
    const url = line.trim();
    if (/^https:\/\//i.test(url) && !(shown ?? []).includes(url)) seen.add(url);
  }
  return [...seen];
}

/** Whether a product is in the UK product feed, and if not, why. Text only. */
function feedNote(product: Product): string {
  const reasons = feedBlockers(
    {
      id: product.id,
      canonicalCode: product.canonicalCode,
      name: product.name,
      image: product.image,
      price: Number(product.price),
      currency: product.currency ?? undefined,
      marketCode: product.marketCode ?? undefined,
      status: product.status,
      lifecycleStatus: product.lifecycleStatus,
      publicationStatus: product.publicationStatus,
      availabilityStatus: product.availabilityStatus,
    },
    "GB",
  );
  return reasons.length === 0 ? "In the product feed" : `Not in the product feed: ${reasons.join(", ")}`;
}

export default function AdminProductsPage() {
  const [data, setData] = useState<ProductsResponse | null>(null);
  const [costSettings, setCostSettings] = useState<MarketCostSettings | undefined>(undefined);
  useEffect(() => {
    setCostSettings(loadSavedCostSettings().GB);
  }, []);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [imageWarning, setImageWarning] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<ProductForm>(emptyForm);

  async function loadCatalogue() {
    try {
      const response = await fetch("/api/admin/products", {
        credentials: "include",
        cache: "no-store",
      });

      if (response.status === 401) {
        window.location.href = "/admin";
        return;
      }

      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error || "Unable to load catalogue.");
      }

      setData(await response.json());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load catalogue.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCatalogue();
  }, []);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setCreating(true);
  }

  function openEdit(product: Product) {
    setCreating(false);
    setEditing(product);
    setForm({
      name: product.name,
      category: product.category,
      price: String(product.price),
      image: product.image,
      gallery: (product.images||[]).filter(url=>url!==product.image).join("\n"),
      imageEvidence: "",
      galleryNotes: {},
      desc: product.desc,
      status: product.status,
      publicationStatus: product.publicationStatus,
    });
  }

  function closeForm() {
    if (editing) returnToId.current = editing.id;
    setCreating(false);
    setEditing(null);
    setForm(emptyForm);
  }

  async function saveProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");

    try {
      const { gallery, imageEvidence, galleryNotes, ...fields } = form;
      const images=gallery.split(/\r?\n/).map(value=>value.trim()).filter(Boolean);
      if(data?.productGalleryVersion===1&&new Set([form.image,...images].filter(Boolean)).size>20)throw new Error("Use at most 20 images including the primary image.");
      // A source note for each extra photo being added. The server decides which products need them.
      const galleryEvidence: Record<string, string> = {};
      if (editing) for (const url of images) if (!editing.images?.includes(url) && galleryNotes[url]?.trim()) galleryEvidence[url] = galleryNotes[url].trim();
      const response = await fetch("/api/admin/products", {
        method: editing ? "PATCH" : "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(editing ? { id: editing.id } : {}),
          ...fields,
          ...(data?.productGalleryVersion===1?{images}:{}),
          ...(editing && Object.keys(galleryEvidence).length ? { galleryEvidence } : {}),
          ...(editing && imageEvidence.trim() ? { imageEvidence: imageEvidence.trim() } : {}),
          price: Number(form.price),
        }),
      });

      const payload = await response.json();

      if (!response.ok) {
        throw new Error(
          payload?.error ||
            (editing ? "Unable to update product." : "Unable to create product.")
        );
      }

      const wantedImage = form.image.trim();
      const savedProduct = payload?.product as Product | undefined;
      setImageWarning(editing && wantedImage && savedProduct && savedProduct.image !== wantedImage
        ? "The product was saved, but its photo is not visible in this market. Check the image source and market before publishing."
        : "");
      closeForm();
      setLoading(true);
      await loadCatalogue();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : editing
            ? "Unable to update product."
            : "Unable to create product."
      );
    } finally {
      setSaving(false);
    }
  }

  const visibleProducts = useMemo(() => {
    if (!data) return [];
    const normalized = query.trim().toLowerCase();

    return data.products.filter((product) => {
      const matchesCategory = category === "All" || product.category === category;
      const matchesQuery =
        !normalized ||
        product.name.toLowerCase().includes(normalized) ||
        product.desc.toLowerCase().includes(normalized);

      return matchesCategory && matchesQuery;
    });
  }, [data, query, category]);

  const formOpen = creating || Boolean(editing);

  // Clicking Edit on a product far down the list opens the form at the top, so bring the form into
  // view; when it closes, take the owner back to the product they were editing.
  const formRef = useRef<HTMLFormElement | null>(null);
  const returnToId = useRef<string | null>(null);
  useEffect(() => {
    const calm = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior: ScrollBehavior = calm ? "auto" : "smooth";
    if (formOpen) {
      formRef.current?.scrollIntoView({ behavior, block: "start" });
      return;
    }
    if (!loading && returnToId.current) {
      const row = document.getElementById("product-row-" + returnToId.current);
      returnToId.current = null;
      row?.scrollIntoView({ behavior, block: "center" });
    }
  }, [formOpen, loading, editing]);

  return (
    <main className="min-h-screen bg-[#f7f8f6] text-[#202923]">
      <AdminPageHeading section="Catalogue" title="Products & catalogue" description="Manage products, prices and publication status.">
        <Link href="/admin/product-images" prefetch={false} className={adminAction}>Product images</Link>
              <a href="/api/admin/product-feed?market=GB" download className={adminAction}>Download product feed (UK)</a>
        <button type="button" onClick={formOpen ? closeForm : openCreate} className={adminPrimaryAction}>
          {formOpen ? "Close form" : "Add product"}
        </button>
      </AdminPageHeading>

      <section className="mx-auto max-w-[1500px] px-4 py-5 sm:px-7 lg:px-8">
        {formOpen && (
          <form
            ref={formRef}
            onSubmit={saveProduct}
            className="mt-6 scroll-mt-24 rounded-2xl border border-gray-200 bg-white p-5"
          >
            <div className="mb-4">
              <h2 className="text-sm font-semibold">
                {editing ? `Edit ${editing.name}` : "Add product"}
              </h2>
              <p className="mt-1 text-xs text-[#52635b]">
                {editing
                  ? "Update catalogue, pricing and publication state."
                  : "Create a new product in the Preview PostgreSQL catalogue."}
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <input
                required
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="Product name"
                className="rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-[#78927d]"
              />
              <select
                value={form.category}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    category: event.target.value,
                  }))
                }
                className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none"
              >
                <option>Travel</option>
                <option>Carry</option>
                <option>Recovery</option>
                <option>Daily</option>
              </select>
              <label className="grid gap-1 text-sm font-medium">
                Price (GBP)
                <span className="relative block">
                  <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-base font-semibold text-[#52635b]">£</span>
                  <input
                    required
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.price}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, price: event.target.value }))
                    }
                    placeholder="0.00"
                    className="w-full rounded-xl border border-gray-200 py-3 pl-9 pr-4 text-sm font-normal outline-none focus:border-[#78927d]"
                  />
                </span>
              </label>
              <input
                value={form.image}
                onChange={(event) =>
                  setForm((current) => ({ ...current, image: event.target.value, imageEvidence: "" }))
                }
                placeholder="Image URL"
                className="rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-[#78927d]"
              />
              {/^https:\/\//i.test(form.image.trim()) && (
                <div className="flex items-center gap-3 text-xs text-[#52635b] md:col-span-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    key={form.image.trim()}
                    src={form.image.trim()}
                    alt="Preview of the image link"
                    className="h-16 w-16 rounded-lg border border-gray-200 object-cover"
                    onError={(event) => { event.currentTarget.style.display = "none"; }}
                  />
                  <span>Preview. Click Save at the bottom to keep it.</span>
                </div>
              )}
              <div className="md:col-span-2">
                <SupplierPhotoPanel
                  productName={editing ? editing.name : form.name}
                  current={form.image}
                  onUse={(url) => setForm((current) => ({ ...current, image: url, imageEvidence: "" }))}
                />
              </div>
              {editing && form.image.trim() && form.image.trim() !== (editing.image || "") && (
                <label className="md:col-span-2 grid gap-2 text-sm">
                  Photo source and permission
                  <input
                    value={form.imageEvidence}
                    onChange={(event) => setForm((current) => ({ ...current, imageEvidence: event.target.value }))}
                    maxLength={1000}
                    className="rounded-xl border border-gray-200 px-4 py-3 text-sm"
                  />
                  <span className="text-xs text-slate-600">Required for a replacement photo on a supplier product. Record who owns it or where you obtained permission.</span>
                </label>
              )}
              <ProductProfitPanel
                productId={editing ? editing.id : null}
                price={form.price}
                onPrice={(value) => setForm((current) => ({ ...current, price: value }))}
                settings={costSettings}
              />
              <label className="md:col-span-2 grid gap-2 text-sm">Additional product images
                <textarea value={form.gallery} disabled={saving||data?.productGalleryVersion!==1} onChange={event=>setForm(current=>({...current,gallery:event.target.value}))} rows={4} placeholder="One HTTPS image URL per line" className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm disabled:bg-gray-100"/>
                <span className="text-xs text-slate-600">{data?.productGalleryVersion===1?'Up to 20 images including the primary image, in the order entered. Upload your own product photos from Product images, then paste their URLs here.':'Gallery editing requires the updated Preview commerce API. Existing single-image editing remains available.'}</span>
              </label>
              {editing && data?.productGalleryVersion===1 && newGalleryUrls(form.gallery, editing.images).map((url, index) => (
                <label key={url} className="md:col-span-2 grid gap-2 text-sm">
                  Source and permission for new gallery photo {index + 1}
                  <span className="break-all text-xs text-slate-600">{url}</span>
                  <input
                    value={form.galleryNotes[url] ?? ""}
                    onChange={(event) => setForm((current) => ({ ...current, galleryNotes: { ...current.galleryNotes, [url]: event.target.value } }))}
                    maxLength={1000}
                    className="rounded-xl border border-gray-200 px-4 py-3 text-sm"
                  />
                  <span className="text-xs text-slate-600">Required on a supplier product, 10 to 1,000 characters. Each photo needs its own note. Replacing or removing a photo removes its approval. Leave blank for your own photos on other products.</span>
                </label>
              ))}
              <select
                value={form.status}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    status: event.target.value as Product["status"],
                  }))
                }
                className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none"
              >
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="archived">Archived</option>
              </select>
              <select
                value={form.publicationStatus}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    publicationStatus: event.target
                      .value as Product["publicationStatus"],
                  }))
                }
                className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none"
              >
                <option value="not_listed">Not listed</option>
                <option value="pending_review">Pending review</option>
                <option value="published">Published</option>
                <option value="held">Held</option>
                <option value="rejected">Rejected</option>
                <option value="withdrawn">Withdrawn</option>
              </select>
              <textarea
                value={form.desc}
                onChange={(event) =>
                  setForm((current) => ({ ...current, desc: event.target.value }))
                }
                placeholder="Short description"
                rows={3}
                className="md:col-span-2 rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-[#78927d]"
              />
            </div>

            <div className="mt-4 flex justify-end">
              <button
                disabled={saving}
                type="submit"
                className="rounded-lg bg-[#17251e] px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {saving
                  ? "Saving..."
                  : editing
                    ? "Save changes"
                    : "Create product"}
              </button>
            </div>
          </form>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="text-xs text-[#52635b]">Products</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">{data?.total ?? "—"}</div>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="text-xs text-[#52635b]">Categories</div>
            <div className="mt-1.5 text-2xl font-semibold tabular-nums">
              {data?.categories.length ?? "—"}
            </div>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="text-xs text-[#52635b]">Environment</div>
            <div className="mt-2 text-lg font-semibold text-[#31543b]">Preview</div>
          </div>
        </div>

        <CjCostWatchPanel
          products={(data?.products ?? []).map((product) => ({ id: product.id, name: product.name, price: product.price }))}
          settings={costSettings}
        />

        <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 md:flex-row">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search products" placeholder="Search products"
            className="min-w-0 flex-1 rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-[#78927d]"
          />
          <select
            aria-label="Category" value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm outline-none"
          >
            <option>All</option>
            {data?.categories.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </div>

        {loading && (
          <div className="py-16 text-center text-sm text-gray-400">
            Loading catalogue...
          </div>
        )}

        {imageWarning && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800" role="alert">{imageWarning}</div>
        )}

        {error && (
          <div className="mt-6 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {!loading && !error && (
          <div className="mt-6 overflow-hidden rounded-2xl border border-gray-200 bg-white">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] border-b border-gray-100 bg-[#fafbf9] px-5 py-3 text-xs font-semibold text-gray-400 xl:grid-cols-[minmax(0,1fr)_110px_95px_125px_68px]">
              <span>Product</span>
              <span className="hidden xl:block">Category</span>
              <span className="hidden xl:block">Price</span>
              <span className="hidden xl:block">Publication</span>
              <span>Action</span>
            </div>

            {visibleProducts.map((product) => (
              <div
                key={product.id}
                id={"product-row-" + product.id}
                className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 border-b border-gray-100 px-3 py-3.5 sm:gap-4 sm:px-5 last:border-b-0 xl:grid-cols-[minmax(0,1fr)_110px_95px_125px_68px]"
              >
                <div className="flex min-w-0 items-center gap-2.5 sm:gap-4">
                  <img
                    src={product.image}
                    alt=""
                    className="size-10 shrink-0 sm:size-14 rounded-xl border border-gray-100 object-cover"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">
                      {product.name}
                    </div>
                    <div className="mt-1 truncate text-xs text-[#52635b]">
                      {product.desc}
                    </div>
                    <div className="mt-2 text-[11px] font-medium uppercase tracking-wide text-gray-400">
                      {product.status} · {PHOTO_SOURCE_LABEL[photoSource(product.image)]}
                    </div>
                    <p className="mt-1 text-xs text-[#52635b]">
                      {feedNote(product)}
                    </p>
                    <p className="mt-1 text-xs text-[#52635b] xl:hidden">
                      £{Number(product.price).toFixed(2)} · {product.publicationStatus.replaceAll("_", " ")}
                    </p>
                  </div>
                </div>
                <div className="hidden text-sm text-gray-500 xl:block">
                  {product.category}
                </div>
                <div className="hidden text-sm font-semibold xl:block">
                  £{Number(product.price).toFixed(2)}
                </div>
                <div className="hidden text-xs text-gray-500 xl:block">
                  {product.publicationStatus.replaceAll("_", " ")}
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(product)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50"
                >
                  Edit
                </button>
              </div>
            ))}

            {visibleProducts.length === 0 && (
              <div className="p-10 text-center text-sm text-gray-400">
                No products match your search.
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
