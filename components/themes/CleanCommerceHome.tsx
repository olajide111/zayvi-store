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
  const shortLabel = addLabel.includes('preview') ? 'Add' : addLabel;

  return (
    <div style={{ background: '#fff', color: '#0a0a0a', fontFamily: 'system-ui, sans-serif' }}>
      <section style={{ maxWidth: 1400, margin: '0 auto', padding: '28px 32px 16px', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 20, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: 'clamp(1.8rem, 3.2vw, 2.6rem)', fontWeight: 700, letterSpacing: '-0.03em', margin: 0 }}>{headline || 'Shop the range.'}</h1>
          <p style={{ fontSize: 14, color: '#666', margin: '6px 0 0' }}>Clear products. Clear prices.</p>
        </div>
        <button onClick={() => onBrowse()} style={{ background: '#000', color: '#fff', border: 'none', padding: '10px 18px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Browse all</button>
      </section>

      {categories.length > 0 && (
        <section style={{ maxWidth: 1400, margin: '0 auto', padding: '0 32px 16px', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {categories.map(c => (
            <button key={c} onClick={() => onBrowse(c)} style={{ border: '1px solid #e5e5e5', background: '#fff', padding: '6px 14px', borderRadius: 4, fontSize: 12, cursor: 'pointer' }}>{c}</button>
          ))}
        </section>
      )}

      <section style={{ maxWidth: 1400, margin: '0 auto', padding: '0 32px 48px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14 }}>
          {products.slice(0, 8).map(p => {
            const imgRef = useRef<HTMLDivElement>(null);
            return (
              <article key={p.id} style={{ border: '1px solid #eee', borderRadius: 4, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <button onClick={() => onOpen(p)} style={{ border: 'none', padding: 0, background: 'none', width: '100%', cursor: 'pointer', display: 'block' }}>
                  <div ref={imgRef} style={{ aspectRatio: '1', background: '#fafafa' }}>
                    {p.image ? <img src={p.image} alt={cleanTitle(p.name)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ccc', fontSize: 12 }}>Image unavailable</div>}
                  </div>
                </button>
                <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                  <div style={{ fontSize: 10, color: '#888', textTransform: 'uppercase', letterSpacing: 0.4 }}>{p.category}</div>
                  <button onClick={() => onOpen(p)} style={{ border: 'none', background: 'none', padding: 0, fontSize: 14, fontWeight: 600, cursor: 'pointer', textAlign: 'left', lineHeight: 1.3 }}>{cleanTitle(p.name)}</button>
                  <div style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>{price(p)}</span>
                    <button onClick={(e) => onAdd(p, e, imgRef.current?.getBoundingClientRect())} style={{ background: '#000', color: '#fff', border: 'none', padding: '8px 12px', fontSize: 12, cursor: 'pointer', borderRadius: 3, fontWeight: 600, whiteSpace: 'nowrap' }}>{shortLabel}</button>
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
