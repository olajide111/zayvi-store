"use client";

type Props = { onShopAll: () => void; onBestSellers: () => void };

export default function Hero({ onShopAll, onBestSellers }: Props) {
  return (
    <section className="z-hero">
      <div className="z-hero-copy">
        <h1>Every kind<br /><em>of you.</em></h1>
        <p className="z-hero-intro">Find your everyday favourites.</p>
        <div className="z-hero-actions">
          <button className="z-button z-button-dark" onClick={onShopAll}>
            Shop the collection
          </button>
        </div>
        <p className="z-preview-note">Store preview · Product range and market availability are being verified.</p>
      </div>
      <div className="z-hero-art" role="img" aria-label="Zayvi everyday essentials">
        <img
          src="https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=1400&q=85"
          alt=""
          fetchPriority="high"
        />
        <div className="z-hero-art-caption">
          <span>THE ZAYVI EDIT</span>
          <span>EVERYDAY ESSENTIALS</span>
        </div>
      </div>
    </section>
  );
}
