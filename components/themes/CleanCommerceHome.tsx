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

export default function CleanCommerceHome({ products, headline, addLabel = 'Add to bag', onOpen, onAdd, onBrowse }: Props) {
  const categories = [...new Set(products.map(p => p.category).filter(Boolean))].slice(0, 5);
  const price = themeProductPrice;

  return (
    <div style={{ background: '#fff', color: '#0a0a0a', fontFamily: 'system-ui, sans-serif' }}>
      <section style={{ maxWidth: 1400, margin: '0 auto', padding: '64px 40px 32px', textAlign: 'center' }}>
        <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#888', marginBottom: 12 }}>The collection</p>
        <h1 style={{ fontSize: 'clamp(2.6rem, 5vw, 4rem)', fontWeight: 700, letterSpacing: '-0.04em', margin: '0 0 16px' }}>{headline || 'Shop the range.'}</h1>
        <p style={{ fontSize: 16, color: '#555', maxWidth: 480, margin: '0 auto 28px' }}>Clear products. Clear prices. Shop directly.</p>
        <button onClick={() => onBrowse()} style={{ background: '#000', color: '#fff', border: 'none', padding: '14px 32px', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Browse all</button>
      </section>

      {categories.length > 0 && (
        <section style={{ maxWidth: 1400, margin: '0 auto', padding: '0 40px 32px', display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          {categories.map(c => (
            <button key={c} onClick={() => onBrowse(c)} style={{ border: '1px solid #e5e5e5', background: '#fff', padding: '8px 18px', borderRadius: 4, fontSize: 13, cursor: 'pointer' }}>{c}</button>
          ))}
        </section>
      )}

      <section style={{ maxWidth: 1400, margin: '0 auto', padding: '0 40px 80px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 16 }}>
          {products.slice(0, 8).map(p => {
            const imgRef = useRef<HTMLDivElement>(null);
            return (
              <article key={p.id} style={{ border: '1px solid #eee', borderRadius: 4, overflow: 'hidden' }}>
                <button onClick={() => onOpen(p)} style={{ border: 'none', padding: 0, background: 'none', width: '100%', cursor: 'pointer', display: 'block' }}>
                  <div ref={imgRef} style={{ aspectRatio: '1', background: '#fafafa' }}>
                    {p.image ? <img src={p.image} alt={cleanTitle(p.name)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ccc', fontSize: 12 }}>Image unavailable</div>}
                  </div>
                </button>
                <div style={{ padding: 12 }}>
                  <div style={{ fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 4 }}>{p.category}</div>
                  <button onClick={() => onOpen(p)} style={{ border: 'none', background: 'none', padding: 0, fontSize: 14, fontWeight: 600, cursor: 'pointer', textAlign: 'left' }}>{cleanTitle(p.name)}</button>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                    <span style={{ fontSize: 14 }}>{price(p)}</span>
                    <button onClick={(e) => onAdd(p, e, imgRef.current?.getBoundingClientRect())} style={{ background: '#000', color: '#fff', border: 'none', padding: '7px 12px', fontSize: 12, cursor: 'pointer', borderRadius: 3, fontWeight: 600 }}>{addLabel}</button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
