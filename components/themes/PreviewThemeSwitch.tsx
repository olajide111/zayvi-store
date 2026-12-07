'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { ALL_STUDIO_THEMES } from '@/lib/theme-registry';

const SWITCHABLE = [
  'everyday-edit',
  'clean-commerce',
  'original',
  'canvas',
  'atelier',
  'horizon',
  'circuit',
  'pantry',
  'habitat',
  'trade',
  'pulse',
  'orbit',
  'studio',
  'bazaar',
  'monolith',
  'playroom',
  'adire',
  'accra',
  'mayfair',
  'camden',
  'soho',
];

export default function PreviewThemeSwitch({ active }: { active: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const options = SWITCHABLE.map(id => ALL_STUDIO_THEMES.find(t => t.id === id)).filter(Boolean) as { id: string; name: string }[];

  function go(id: string) {
    const next = new URLSearchParams(params.toString());
    next.set('theme', id);
    router.push(`/?${next.toString()}`);
  }

  return (
    <div style={{ position: 'sticky', top: 0, zIndex: 40, background: '#111', color: '#fff', display: 'flex', gap: 6, padding: '8px 12px', overflowX: 'auto' }}>
      <span style={{ fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', opacity: 0.7, alignSelf: 'center', marginRight: 4, whiteSpace: 'nowrap' }}>Theme</span>
      {options.map(t => (
        <button
          type="button"
          key={t.id}
          onClick={() => go(t.id)}
          style={{ border: 'none', background: t.id === active ? '#fff' : 'transparent', color: t.id === active ? '#111' : '#fff', padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}
        >{t.name}</button>
      ))}
    </div>
  );
}
