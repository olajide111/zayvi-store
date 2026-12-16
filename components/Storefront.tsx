"use client";

import original from "./original.module.css";
import { ArrowRight, Check, RefreshCw, Search, SlidersHorizontal, X } from "lucide-react";
import type { StorefrontMarketSettings } from "@/lib/storefront-market";
import type { SocialLinks } from "@/lib/social-links";
import { contentUrl, type ContentMarket } from "@/lib/storefront-content";
import { animateToBag } from "@/lib/animate-to-bag";
import { useStorefrontBasket } from "@/hooks/useStorefrontBasket";
import { useState, useEffect, useRef } from "react";
import type { StorefrontProduct, StorefrontProductsResponse } from "@/lib/storefront-products";
import MarketSwitcher from "@/components/MarketSwitcher";
import Header from "@/components/Header";
import Hero from "@/components/Hero";
import TrustBar from "@/components/TrustBar";
import BestSellers from "@/components/BestSellers";
import CategoryGrid from "@/components/CategoryGrid";
import ProductCard from "@/components/ProductCard";
import CartDrawer from "@/components/CartDrawer";
import DefaultStoreQuickShop from "./pilots/DefaultStoreQuickShop";
import { marketDetails, marketPath, productPath } from "@/lib/storefront-market";
import { isMarketplaceProduct } from "@/lib/marketplace";
import QuickView from "@/components/QuickView";
import Newsletter from "@/components/Newsletter";
import DefaultStoreFooter from "./pilots/DefaultStoreFooter";
import Footer from "@/components/Footer";
import DefaultStorefrontHero from "@/components/DefaultStorefrontHero";
import DefaultStorefrontCampaign from "@/components/DefaultStorefrontCampaign";
import defaultStyles from "./default-storefront.module.css";
import shopLayout from "./pilots/default-store-shop.module.css";
import ThemedShop from "@/components/themes/ThemedShop";
import { themeCatalogue } from "@/lib/theme-catalogue";
import type { resolveReleasedTheme } from "@/lib/released-theme";

const STORE_COLOR = "#171714";

export default function Storefront({ marketCode, marketSettings, socialLinks, defaultDesign = false, releasedDesign, initialProductId }: {
  marketCode: ContentMarket;
  marketSettings: StorefrontMarketSettings;
  socialLinks: SocialLinks;
  defaultDesign?: boolean;
  initialProductId?: string;
  releasedDesign?: NonNullable<ReturnType<typeof resolveReleasedTheme>>;
}) {
  const [products, setProducts] = useState<StorefrontProduct[]>([]);
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [catalogueError, setCatalogueError] = useState("");
  const [catalogueRetry, setCatalogueRetry] = useState(0);
  const basket = useStorefrontBasket(marketCode);
  const [cartOpen, setCartOpen] = useState(false);
  const [qv, setQv] = useState<StorefrontProduct | null>(null);
  const initialProductOpened = useRef(false);
  const [cat, setCat] = useState("All");
  const [query, setQuery] = useState("");
  const [catalogueToolsOpen, setCatalogueToolsOpen] = useState(false);
  const [sort,setSort]=useState("featured");
  const [scrolled, setScrolled] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const bagButtonRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const bestRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (catalogueToolsOpen) searchRef.current?.focus({ preventScroll: true });
  }, [catalogueToolsOpen]);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", fn);
    return () => window.removeEventListener("scroll", fn);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadProducts() {
      try {
        setCatalogueLoading(true);
        const response = await fetch(
          `/api/storefront/products?market=${encodeURIComponent(marketCode)}`,
          { cache: "no-store" }
        );
        const payload = (await response.json()) as StorefrontProductsResponse & {
          error?: string;
        };

        if (!response.ok) {
          throw new Error(payload.error || "Unable to load the catalogue.");
        }

        if (!cancelled) {
          const available = Array.isArray(payload.products) ? payload.products : [];
          setProducts(available);
          if (initialProductId && !initialProductOpened.current) {
            const product = available.find(item => item.id === initialProductId && isMarketplaceProduct(item, marketCode));
            if (product) {
              initialProductOpened.current = true;
              setQv(product);
            }
          }
          setCatalogueError("");
        }
      } catch (error) {
        if (!cancelled) {
          setCatalogueError(
            error instanceof Error ? error.message : "Unable to load the catalogue."
          );
        }
      } finally {
        if (!cancelled) setCatalogueLoading(false);
      }
    }

    loadProducts();
    return () => {
      cancelled = true;
    };
  }, [marketCode, catalogueRetry, initialProductId]);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    if (!defaultDesign) toastTimer.current = setTimeout(() => setToast(null), 2200);
  };

  const scrollToGrid = () => gridRef.current?.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
  const scrollToBest = () => bestRef.current?.scrollIntoView({ behavior: "smooth" });

  function browseCategory(category: string) {
    setCat(category);
    setQuery("");
    setCatalogueToolsOpen(false);
    scrollToGrid();
  }

  function openSearch() {
    setCat("All");
    setCatalogueToolsOpen(true);
    gridRef.current?.scrollIntoView();
    searchRef.current?.focus({ preventScroll: true });
  }

  const addToCart = (product: StorefrontProduct, qty = 1, color?: string, size?: string) => {
    basket.addToCart(product, qty, color, size);
    if (defaultDesign) {
      const active = document.activeElement;
      const image = active?.closest('[role="dialog"]')?.querySelector('img');
      animateToBag(product.image, image ?? active, bagButtonRef.current);
      setQv(null);
    }
    showToast(defaultDesign ? "Added" : `${product.name} added to basket`);
  };

  const marketCategories = [...new Set(products.map(product => product.category).filter(Boolean))];
  const categories = ["All", ...marketCategories];
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtered = products.filter((product) => {
    if (cat !== "All" && product.category !== cat) return false;
    if (terms.length === 0) return true;
    const searchable = [product.name, product.category, product.canonicalCode, product.desc].join(" ").toLowerCase();
    return terms.every((term) => searchable.includes(term));
  });

  const draft = releasedDesign?.config.draft;

  return (
    <div className={defaultDesign && !releasedDesign ? `${original.root} ${shopLayout.shop}` : original.root} data-store-design={releasedDesign?.theme.id ?? (defaultDesign ? "default" : "original")} style={{minHeight:"100vh"}}>
      {!defaultDesign && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-[#142e26] px-3 py-1 text-xs text-white">
          <span className="py-1">Zayvi Store Preview</span>
          <MarketSwitcher market={marketCode} settings={marketSettings} />
        </div>
      )}

      {releasedDesign && draft ? (
        <ThemedShop
          key={releasedDesign.releaseId}
          theme={releasedDesign.theme}
          market={marketCode}
          brand={draft.brand}
          headline={draft.headline}
          font={draft.font}
          motion={draft.motion}
          palette={draft.palette}
          colourInput={draft.colours}
          view="home"
          source="store"
          shopping={{
            products: themeCatalogue({ products, market: marketCode, currency: marketCode === "NG" ? "NGN" : "GBP" }),
            loading: catalogueLoading,
            error: catalogueError,
            retry: () => setCatalogueRetry(value => value + 1),
            cartCount: basket.cartCount,
            openCart: () => setCartOpen(true),
            selectProduct: id => {
              const product = products.find(item => item.id === id);
              if (!product) return;
              if (product.colors.length || product.sizes.length) setQv(product);
              else addToCart(product);
            },
          }}
        />
      ) : <>
      <Header
        market={marketCode}
        categories={defaultDesign ? undefined : marketCategories}
        onBestSellers={defaultDesign ? () => browseCategory("All") : scrollToBest}
        cartCount={basket.cartCount}
        bagButtonRef={bagButtonRef}
        marketSelector={defaultDesign ? <MarketSwitcher market={marketCode} settings={marketSettings} compact /> : undefined}
        onCartOpen={() => { setToast(null); setCartOpen(true); }}
        onShopAll={() => browseCategory("All")}
        onCategory={browseCategory}
        onSearch={openSearch}
        scrolled={scrolled}
        defaultDesign={defaultDesign}
      />

      {defaultDesign ? <DefaultStorefrontHero
        products={products}
        loading={catalogueLoading}
        onShopAll={() => browseCategory("All")}
      /> : <Hero
        products={products}
        loading={catalogueLoading}
        onShopAll={() => browseCategory("All")}
        onBestSellers={scrollToBest}
      />}

      {!defaultDesign && <>
        <TrustBar market={marketCode} />
        <div ref={bestRef} className="scroll-mt-36">
          <BestSellers products={products} onView={(p) => setQv(p)} onAdd={addToCart} />
        </div>
        <CategoryGrid onSelect={browseCategory} products={products} />
      </>}

      <section ref={gridRef} aria-labelledby="catalogue-title" className={defaultDesign ? `${shopLayout.section} ${shopLayout.homeProducts} scroll-mt-36` : "mx-auto max-w-[1280px] scroll-mt-36 px-4 pt-8 pb-16 sm:px-6"}>
        <div className={defaultDesign ? defaultStyles.catalogueHeading : "mb-6 flex flex-wrap items-center justify-between gap-3"}>
          <h2 id="catalogue-title" className="text-2xl font-semibold tracking-tight">{cat === "All" ? (defaultDesign ? "The current collection." : "All products") : cat}</h2>
          {defaultDesign && (
            <button type="button" className={defaultStyles.storefrontAction}
              aria-expanded={catalogueToolsOpen} aria-controls="catalogue-tools"
              onClick={() => setCatalogueToolsOpen(current => !current)}>
              <SlidersHorizontal size={17} aria-hidden="true" />
              Search and sort
            </button>
          )}
          {(!defaultDesign || categories.length > 2 || cat !== "All") && <div role="group" aria-label="Filter collection by category" className={defaultDesign ? defaultStyles.catalogueFilters : "flex flex-wrap gap-2"}>
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={cat === c}
                onClick={() => setCat(c)}
                className={defaultDesign ? defaultStyles.catalogueFilter : undefined}
                style={defaultDesign ? undefined : {
                  padding: "6px 14px",
                  borderRadius: 20,
                  border: cat === c ? `2px solid ${STORE_COLOR}` : "1px solid #e5e5e5",
                  background: cat === c ? "#f0fdf4" : "#fff",
                  color: cat === c ? STORE_COLOR : "#555",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {c}
              </button>
            ))}
          </div>}
        </div>

        <div id="catalogue-tools" className={defaultDesign && !catalogueToolsOpen ? "hidden" : "mb-5 flex flex-wrap items-center gap-3"}>
          <label className="relative block w-full sm:max-w-md">
            <span className="sr-only">Search the catalogue</span>
            <Search aria-hidden="true" size={18} className="pointer-events-none absolute top-3.5 left-3 text-[#52635b]" />
            <input ref={searchRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder="Search products or product code"
              className={`min-h-11 w-full rounded-lg border border-[#9eafa3] bg-white px-3 pl-9 text-base text-[#172a21]${defaultDesign ? ` ${defaultStyles.catalogueField}` : ""}`} />
          </label>
          {(!defaultDesign || products.length > 1) && <label className="flex min-h-11 items-center gap-2 text-sm">Sort by<select aria-label="Sort products" value={sort} onChange={e=>setSort(e.target.value)} className={`min-h-11 rounded-lg border border-[#cbd6c6] bg-white px-3${defaultDesign ? ` ${defaultStyles.catalogueField}` : ""}`}><option value="featured">Catalogue order</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="name">Name: A–Z</option></select></label>}
          {!catalogueLoading && !catalogueError && (terms.length > 0 || cat !== "All") && (
            <p role="status" className="text-sm text-[#52635b]">{filtered.length} {filtered.length === 1 ? "product" : "products"}</p>
          )}
        </div>

        {catalogueLoading ? (
          <div style={{ textAlign: "center", padding: 60, color: "#777" }}>
            Loading the Zayvi catalogue...
          </div>
        ) : catalogueError ? (
          <div style={{ textAlign: "center", padding: 60, color: "#9a3412" }}>
            <p role="status">{catalogueError}</p>
            <button type="button" className={defaultDesign ? `mt-2 ${defaultStyles.storefrontAction}` : "min-h-11 underline"}
              onClick={() => setCatalogueRetry(value => value + 1)}>
              {defaultDesign && <RefreshCw size={16} aria-hidden="true" />} Retry catalogue
            </button>
          </div>
        ) : (
          <>
            <div className={defaultDesign ? shopLayout.grid : original.browseGrid}>
              {[...filtered].sort((a,b)=>sort==="price-low"?a.price-b.price:sort==="price-high"?b.price-a.price:sort==="name"?a.name.localeCompare(b.name):0).map((p) => (
                <ProductCard key={p.id} product={p} onView={(prod) => setQv(prod)} onAdd={addToCart} defaultDesign={defaultDesign} />
              ))}
            </div>

            {filtered.length === 0 && (
              <div className="rounded-xl border border-[#dfe6e1] bg-white px-4 py-10 text-center text-sm text-[#52635b]">
                <p>{terms.length ? "No products match your search." : cat !== "All" ? `No ${cat} products are available in this market yet.` : "No products are available in this market yet."}</p>
                {(terms.length > 0 || cat !== "All") && (
                  <button type="button" onClick={() => { setCat("All"); setQuery(""); searchRef.current?.focus(); }}
                    className={defaultDesign ? `mt-2 ${defaultStyles.storefrontAction}` : "mt-2 min-h-11 font-semibold text-[#215241] underline"}>
                    {defaultDesign && <X size={16} aria-hidden="true" />} Clear filters
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {defaultDesign ? (
        <>
          <TrustBar market={marketCode} />
          <DefaultStorefrontCampaign product={products.find(product => product.image)} onShopAll={() => browseCategory("All")} />
          <DefaultStoreFooter brand="ZAYVI" home={marketPath("/", marketCode)} socialLinks={socialLinks}
            shop={[{label:"Explore the collection",action:()=>browseCategory("All")},...categories.filter(category=>category!=="All").map(category=>({label:category,action:()=>browseCategory(category)}))]}
            help={[
              {label:"Delivery",href:contentUrl(marketCode,"shipping")},
              {label:"Returns Policy",href:contentUrl(marketCode,"returns")},
              {label:"Track an order",href:contentUrl(marketCode,"tracking")},
              {label:"FAQs",href:contentUrl(marketCode,"faqs")},
              {label:"Contact",href:contentUrl(marketCode,"contact")},
              {label:"Privacy",href:contentUrl(marketCode,"privacy")},
              {label:"Terms of sale",href:contentUrl(marketCode,"terms")},
              {label:"Guides",href:contentUrl(marketCode)},
            ]}
          />
        </>
      ) : <>
        <Newsletter market={marketCode} />
        <Footer market={marketCode} socialLinks={socialLinks} onShopAll={() => browseCategory("All")} />
      </>}
      </>}

      <CartDrawer
        cart={basket.cart}
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        defaultDesign={defaultDesign}
        onQty={basket.updateQty}
        onRemove={basket.removeFromCart}
        onCreateDraftOrder={basket.createPreviewDraftOrder}
        verifiedSubtotal={basket.verifiedSubtotal}
        pricingState={basket.pricingState}
        pricingIssue={basket.pricingIssue}
        onRetryPricing={basket.retryPricing}
        marketCode={marketCode}
      />

      {defaultDesign ? qv && <DefaultStoreQuickShop
        key={qv.id}
        name={qv.name}
        image={qv.image}
        category={qv.category}
        description={qv.desc}
        sizes={qv.sizes}
        colours={qv.colors.map(colour => colour.name)}
        ready={basket.cartHydrated}
        maxQuantity={20}
        formatTotal={quantity => new Intl.NumberFormat(marketCode === "NG" ? "en-NG" : "en-GB", {
          style: "currency",
          currency: marketDetails[marketCode].currency,
        }).format(qv.price * quantity)}
        productHref={productPath(qv.id, marketCode)}
        onClose={() => setQv(null)}
        onAdd={(quantity, colour, size) => addToCart(qv, quantity, colour, size)}
      /> : <QuickView product={qv} open={!!qv} onClose={() => setQv(null)} onAdd={addToCart} />}


      {defaultDesign && toast && (
        <aside hidden={cartOpen || Boolean(qv)} className={defaultStyles.basketConfirmation} aria-label="Basket update">
          <Check size={18} aria-hidden="true" />
          <p role="status">{toast}</p>
          <button type="button" onClick={() => setCartOpen(true)}>
            Bag <ArrowRight size={16} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss basket update"><X size={18} aria-hidden="true" /></button>
        </aside>
      )}
      {!defaultDesign && toast && (
        <div style={{ position: "fixed", bottom: 28, left: "50%", transform: "translateX(-50%)", background: "#111", color: "#fff", padding: "12px 24px", borderRadius: 40, fontSize: 13, fontWeight: 700, zIndex: 9999, boxShadow: "0 8px 28px rgba(0,0,0,.2)" }}>
          {toast}
        </div>
      )}
    </div>
  );
}
