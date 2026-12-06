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

export default function EverydayEditHome({ products, headline, addLabel = 'Add to bag', onOpen, onAdd, onBrowse }: Props) {
  const featured = products.slice(0, 4);
  const categories = [...new Set(products.map(p => p.category).filter(Boolean))].slice(0, 4);
  const price = themeProductPrice;

  return (
    <div style={{ background: '#f8f8f6', color: '#111', fontFamily: 'Georgia, serif' }}>
      <section style={{ display: 'grid', gridTemplateColumns: '1fr 1.1fr', minHeight: 520, maxWidth: 1400, margin: '0 auto', padding: '48px 40px', gap: 48, alignItems: 'center' }}>
        <div>
          <p style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: '#888', marginBottom: 16, fontFamily: 'system-ui, sans-serif' }}>The current collection</p>
          <h1 style={{ fontSize: 'clamp(2.8rem, 5vw, 4.2rem)', lineHeight: 1.05, fontWeight: 500, letterSpacing: '-0.03em', margin: '0 0 20px' }}>{headline || 'Every kind of you.'}</h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#444', maxWidth: 420, marginBottom: 32, fontFamily: 'system-ui, sans-serif' }}>Useful pieces, thoughtfully presented. Find something that feels like yours.</p>
          <button onClick={() => onBrowse()} style={{ background: '#17251e', color: '#fff', border: 'none', padding: '14px 28px', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'system-ui, sans-serif' }}>Shop the collection</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {featured.slice(0, 2).map((p) => (
            <button key={p.id} onClick={() => onOpen(p)} style={{ border: 'none', padding: 0, background: 'none', cursor: 'pointer', textAlign: 'left' }}>
              <div style={{ aspectRatio: '3/4', background: '#eee', overflow: 'hidden', borderRadius: 4 }}>
                {p.image ? <img src={p.image} alt={cleanTitle(p.name)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#aaa', fontSize: 13, fontFamily: 'system-ui, sans-serif' }}>Image unavailable</div>}
              </div>
              <div style={{ marginTop: 10, fontSize: 14, fontFamily: 'system-ui, sans-serif' }}>{cleanTitle(p.name)}</div>
              <div style={{ fontSize: 13, color: '#666', marginTop: 2 }}>{price(p)}</div>
            </button>
          ))}
        </div>
      </section>

      {categories.length > 0 && (
        <section style={{ maxWidth: 1400, margin: '0 auto', padding: '24px 40px 48px' }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {categories.map(c => (
              <button key={c} onClick={() => onBrowse(c)} style={{ border: '1px solid #ddd', background: '#fff', padding: '10px 20px', borderRadius: 20, fontSize: 13, cursor: 'pointer', fontFamily: 'system-ui, sans-serif' }}>{c}</button>
            ))}
          </div>
        </section>
      )}

      <section style={{ maxWidth: 1400, margin: '0 auto', padding: '0 40px 80px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 28 }}>
          <h2 style={{ fontSize: 28, fontWeight: 500, margin: 0 }}>Made for every day.</h2>
          <button onClick={() => onBrowse()} style={{ background: 'none', border: 'none', textDecoration: 'underline', fontSize: 13, cursor: 'pointer', fontFamily: 'system-ui, sans-serif' }}>View all</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 20 }}>
          {products.slice(0, 8).map(p => {
            const imgRef = useRef<HTMLDivElement>(null);
            return (
              <article key={p.id} style={{ background: '#fff', borderRadius: 6, overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,.04)' }}>
                <button onClick={() => onOpen(p)} style={{ border: 'none', padding: 0, background: 'none', width: '100%', cursor: 'pointer', display: 'block' }}>
                  <div ref={imgRef} style={{ aspectRatio: '1', background: '#f3f3f1' }}>
                    {p.image ? <img src={p.image} alt={cleanTitle(p.name)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#aaa', fontSize: 12, fontFamily: 'system-ui, sans-serif' }}>Image unavailable</div>}
                  </div>
                </button>
                <div style={{ padding: '14px 14px 16px' }}>
                  <div style={{ fontSize: 11, color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4, fontFamily: 'system-ui, sans-serif' }}>{p.category}</div>
                  <button onClick={() => onOpen(p)} style={{ border: 'none', background: 'none', padding: 0, fontSize: 14, fontWeight: 500, cursor: 'pointer', textAlign: 'left', fontFamily: 'system-ui, sans-serif' }}>{cleanTitle(p.name)}</button>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                    <span style={{ fontSize: 14 }}>{price(p)}</span>
                    <button onClick={(e) => onAdd(p, e, imgRef.current?.getBoundingClientRect())} style={{ background: '#17251e', color: '#fff', border: 'none', padding: '8px 14px', fontSize: 12, cursor: 'pointer', borderRadius: 4, fontFamily: 'system-ui, sans-serif', fontWeight: 600 }}>{addLabel}</button>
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
