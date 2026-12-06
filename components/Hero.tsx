"use client";

type Props = { onShopAll: () => void; onBestSellers: () => void };

export default function Hero({ onShopAll, onBestSellers }: Props) {
  return (
    <section className="z-hero-cinematic">
      <img
        src="https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=1800&q=85"
        alt=""
        className="z-hero-bg"
      />
      <div className="z-hero-overlay" />
      <div className="z-hero-content">
        <p className="z-hero-eyebrow">The Zayvi Edit</p>
        <h1>Everyday essentials,<br /><em>considered.</em></h1>
        <p className="z-hero-sub">
          Useful pieces. A little more character. Explore the things that make your everyday feel more like you.
        </p>
        <div className="z-hero-actions">
          <button type="button" className="z-btn-primary" onClick={onShopAll}>Shop the edit</button>
          <button type="button" className="z-btn-ghost" onClick={onBestSellers}>View collections</button>
        </div>
      </div>
    </section>
  );
}
