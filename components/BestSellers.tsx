"use client";

import type { StorefrontProduct } from "@/lib/storefront-products";
import ProductCard from "./ProductCard";

type Props = {
  products: StorefrontProduct[];
  onView: (p: StorefrontProduct) => void;
  onAdd: (p: StorefrontProduct, qty?: number, color?: string, size?: string) => void;
};

export default function BestSellers({ products, onView, onAdd }: Props) {
  const featured = products.slice(0, 4);
  if (featured.length === 0) return null;

  return (
    <section style={{ maxWidth: 1320, margin: "0 auto", padding: "56px 32px 24px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 28 }}>
        <h2 style={{ fontFamily: "Georgia, serif", fontSize: 32, fontWeight: 500, letterSpacing: "-0.02em", margin: 0, color: "#0f1f18" }}>
          Featured this season
        </h2>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 24 }}>
        {featured.map((p) => (
          <ProductCard key={p.id} product={p} onView={onView} onAdd={onAdd} />
        ))}
      </div>
    </section>
  );
}
