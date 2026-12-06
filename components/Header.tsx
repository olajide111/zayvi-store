"use client";

type Props = {
  cartCount: number;
  onCartOpen: () => void;
  onShopAll: () => void;
  onCategory: (cat: string) => void;
  scrolled: boolean;
};

export default function Header({ cartCount, onCartOpen, onShopAll }: Props) {
  return (
    <header className="sticky top-0 z-[900] border-b border-[#e8e4dc] bg-[#faf8f5]">
      <div className="mx-auto flex h-[72px] max-w-[1400px] items-center justify-between px-8">
        <nav className="flex items-center gap-6 text-[14px] text-[#3a3a3a]">
          <button type="button" onClick={onShopAll} className="hover:opacity-70">Shop</button>
          <button type="button" onClick={onShopAll} className="hover:opacity-70">Collections</button>
          <button type="button" onClick={onShopAll} className="hover:opacity-70">About</button>
          <button type="button" onClick={onShopAll} className="hover:opacity-70">Journal</button>
        </nav>
        <button type="button" onClick={onShopAll} className="font-serif text-[28px] tracking-[0.18em] text-[#1a1a1a]">
          ZAYVI
        </button>
        <div className="flex items-center gap-5 text-[#1a1a1a]">
          <button type="button" aria-label="Search" className="text-lg">⌕</button>
          <button type="button" aria-label="Account" className="text-lg">👤</button>
          <button type="button" onClick={onCartOpen} aria-label="Bag" className="relative text-lg">
            🛍
            <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#1a1a1a] px-1 text-[10px] text-white">
              {cartCount}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
