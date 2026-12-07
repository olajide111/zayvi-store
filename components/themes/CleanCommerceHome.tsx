'use client';

import type { StudioProduct } from '@/lib/theme-studio';
import { themeProductPrice } from '@/lib/theme-catalogue';
import { useRef, type ReactNode } from 'react';

type Props = {
  products: StudioProduct[];
  headline: string;
  addLabel?: string;
  onOpen: (product: StudioProduct) => void;
  onAdd: (product: StudioProduct, e?: React.MouseEvent, origin?: DOMRect) => void;
  onBrowse: (category?: string) => void;
};

function cleanTitle(raw: string): string {
  if (!raw) return 'Untitled';
  return raw.replace(/\b(wholesale|dropshipping|supplier|factory|oem|odm)\b/gi, '').replace(/\s{2,}/g, ' ').trim().slice(0, 60) || 'Untitled';
}

function Card({ product, shortLabel, onOpen, onAdd }: {
  product: StudioProduct;
  shortLabel: string;
  onOpen: (p: StudioProduct) => void;
  onAdd: (p: StudioProduct, e?: React.MouseEvent, origin?: DOMRect) => void;
}) {
  const imgRef = useRef<HTMLDivElement>(null);
  const price = themeProductPrice;
  return (
    <article style={{ border: '1px solid #eee', borderRadius: 4, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <button type="button" onClick={() => onOpen(product)} style={{ border: 'none', padding: 0, background: 'none', width: '100%', cursor: 'pointer', display: 'block' }}>
        <div ref={imgRef} style={{ aspectRatio: '1', background: '#fafafa' }}>
          {product.image ? <img src={product.image} alt={cleanTitle(product.name)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ccc', fontSize: 12 }}>Image unavailable</div>}
        </div>
      </button>
      <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
        <div style={{ fontSize: 10, color: '#888', textTransform: 'uppercase', letterSpacing: 0.4 }}>{product.category}</div>
        <button type="button" onClick={() => onOpen(product)} style={{ border: 'none', background: 'none', padding: 0, fontSize: 14, fontWeight: 600, cursor: 'pointer', textAlign: 'left', lineHeight: 1.3 }}>{cleanTitle(product.name)}</button>
        <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>{price(product)}</span>
          <button type="button" onClick={(e) => onAdd(product, e, imgRef.current?.getBoundingClientRect())} style={{ background: '#000', color: '#fff', border: 'none', padding: '8px 12px', fontSize: 12, cursor: 'pointer', borderRadius: 3, fontWeight: 600, whiteSpace: 'nowrap' }}>{shortLabel}</button>
        </div>
      </div>
    </article>
  );
}

export default function CleanCommerceHome({ products, headline, addLabel = 'Add to bag', onOpen, onAdd, onBrowse }: Props) {
  const categories = [...new Set(products.map(p => p.category).filter(Boolean))].slice(0, 5);
  const shortLabel = addLabel.includes('preview') ? 'Add' : addLabel;

  return (
    <div style={{ background: '#fff', color: '#0a0a0a', fontFamily: 'system-ui, sans-serif' }}>
      <section style={{ maxWidth: 1400, margin: '0 auto', padding: '36px 32px 12px' }}>
        <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#888', margin: '0 0 10px' }}>The collection</p>
        <h1 style={{ fontSize: 'clamp(1.8rem, 3.2vw, 2.6rem)', fontWeight: 700, letterSpacing: '-0.03em', margin: 0 }}>{headline || 'Shop the range.'}</h1>
        <p style={{ fontSize: 15, color: '#444', maxWidth: 520, margin: '10px 0 0', lineHeight: 1.5 }}>Clear products. Clear prices. Browse a category, open a piece, or add it to the bag.</p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
          <button type="button" onClick={() => onBrowse()} style={{ background: '#000', color: '#fff', border: 'none', padding: '10px 18px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Browse all</button>
          {categories.map(c => (
            <button type="button" key={c} onClick={() => onBrowse(c)} style={{ border: '1px solid #e5e5e5', background: '#fff', padding: '10px 16px', borderRadius: 4, fontSize: 13, cursor: 'pointer' }}>{c}</button>
          ))}
        </div>
      </section>

      <section style={{ maxWidth: 1400, margin: '0 auto', padding: '20px 32px 48px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14 }}>
          {products.slice(0, 8).map(p => (
            <Card key={p.id} product={p} shortLabel={shortLabel} onOpen={onOpen} onAdd={onAdd} />
          ))}
        </div>
      </section>
    </div>
  );
}
