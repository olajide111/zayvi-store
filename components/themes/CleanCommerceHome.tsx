'use client';

import type { StudioProduct } from '@/lib/theme-studio';
import { themeProductPrice } from '@/lib/theme-catalogue';
import { useRef } from 'react';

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
  const featured = products.find(p => p.image) || products[0];
  const rest = products.filter(p => p.id !== featured?.id).slice(0, 7);

  return (
    <div style={{ background: '#fff', color: '#0a0a0a', fontFamily: 'system-ui, sans-serif' }}>
      <section style={{ maxWidth: 1400, margin: '0 auto', padding: '28px 24px 8px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 28, alignItems: 'center' }}>
        <div>
          <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#888', margin: '0 0 12px' }}>Welcome</p>
          <h1 style={{ fontSize: 'clamp(2.2rem, 5vw, 3.4rem)', fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 1.05, margin: 0 }}>{headline || 'Shop the range.'}</h1>
          <p style={{ fontSize: 16, color: '#444', maxWidth: 460, margin: '14px 0 0', lineHeight: 1.6 }}>A clear shop for the things you actually use. Open a piece, compare prices, and add what you want to the bag.</p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 22 }}>
            <button type="button" onClick={() => onBrowse()} style={{ background: '#000', color: '#fff', border: 'none', padding: '12px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Shop the range</button>
            {featured && <button type="button" onClick={() => onOpen(featured)} style={{ background: 'transparent', color: '#111', border: '1px solid #ddd', padding: '12px 20px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>See featured</button>}
          </div>
        </div>
        {featured && (
          <button type="button" onClick={() => onOpen(featured)} style={{ border: 'none', padding: 0, background: '#f6f6f6', cursor: 'pointer', borderRadius: 6, overflow: 'hidden', aspectRatio: '4/3' }}>
            {featured.image ? <img src={featured.image} alt={cleanTitle(featured.name)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#aaa', minHeight: 220 }}>Featured image unavailable</div>}
          </button>
        )}
      </section>

      {categories.length > 0 && (
        <section style={{ maxWidth: 1400, margin: '0 auto', padding: '24px 24px 8px' }}>
          <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#888', margin: '0 0 12px' }}>Browse by category</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {categories.map(c => (
              <button type="button" key={c} onClick={() => onBrowse(c)} style={{ border: '1px solid #e5e5e5', background: '#fff', padding: '10px 16px', borderRadius: 4, fontSize: 13, cursor: 'pointer' }}>{c}</button>
            ))}
          </div>
        </section>
      )}

      <section style={{ maxWidth: 1400, margin: '0 auto', padding: '28px 24px 48px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 }}>
          <h2 style={{ fontSize: 22, fontWeight: 650, margin: 0 }}>The range</h2>
          <button type="button" onClick={() => onBrowse()} style={{ background: 'none', border: 'none', textDecoration: 'underline', fontSize: 13, cursor: 'pointer' }}>View all</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14 }}>
          {(rest.length ? rest : products.slice(0, 8)).map(p => (
            <Card key={p.id} product={p} shortLabel={shortLabel} onOpen={onOpen} onAdd={onAdd} />
          ))}
        </div>
      </section>
    </div>
  );
}
