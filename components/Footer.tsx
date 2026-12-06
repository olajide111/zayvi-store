"use client";

import { useEffect, useState, type CSSProperties } from "react";

type SocialLinks = Partial<Record<"instagram" | "facebook" | "youtube" | "tiktok", string>>;

type Props = {
  onPage: (key: string) => void;
  onShopAll: () => void;
};

const icons: Record<string, string> = {
  instagram: "M7.03.084c-1.277.06-2.149.264-2.911.563-.789.308-1.458.72-2.123 1.388-.665.668-1.075 1.337-1.38 2.127-.295.764-.496 1.637-.552 2.914-.056 1.278-.069 1.688-.063 4.947.006 3.259.021 3.667.083 4.947.061 1.277.264 2.148.563 2.911.308.789.72 1.457 1.388 2.123.668.665 1.337 1.074 2.129 1.38.763.295 1.636.496 2.913.552 1.277.056 1.688.069 4.946.063 3.258-.006 3.668-.021 4.948-.081 1.28-.061 2.147-.265 2.91-.563.789-.309 1.458-.72 2.123-1.388.665-.668 1.074-1.338 1.379-2.128.296-.763.497-1.636.552-2.912.056-1.281.069-1.69.063-4.948-.006-3.258-.021-3.667-.082-4.947-.061-1.28-.264-2.149-.563-2.912-.308-.789-.72-1.457-1.388-2.123C21.3 1.33 20.628.921 19.838.617 19.074.321 18.202.12 16.924.065 15.647.009 15.236-.005 11.977.001 8.718.008 8.31.022 7.03.084m.14 21.693c-1.17-.051-1.805-.245-2.229-.408-.561-.216-.96-.477-1.382-.895-.422-.418-.681-.819-.9-1.378-.164-.423-.362-1.058-.417-2.228-.06-1.265-.072-1.644-.079-4.848-.007-3.204.005-3.583.061-4.848.05-1.169.246-1.805.408-2.228.216-.561.476-.96.895-1.382.419-.422.818-.681 1.378-.9.423-.165 1.058-.361 2.227-.417 1.266-.06 1.645-.072 4.848-.079 3.203-.007 3.584.005 4.85.061 1.169.051 1.805.245 2.228.408.561.216.96.475 1.382.895.422.419.682.818.9 1.379.165.422.362 1.056.417 2.226.06 1.266.074 1.645.08 4.848.006 3.203-.006 3.583-.061 4.848-.051 1.17-.245 1.806-.408 2.229-.216.56-.476.96-.895 1.381-.419.422-.818.681-1.378.9-.422.165-1.058.362-2.226.417-1.266.06-1.645.072-4.849.079-3.205.007-3.583-.006-4.848-.061M16.953 5.586a1.44 1.44 0 1 0 1.437-1.442 1.44 1.44 0 0 0-1.437 1.442M5.839 12.012c.007 3.403 2.771 6.156 6.173 6.149 3.403-.007 6.157-2.77 6.151-6.173-.007-3.403-2.771-6.157-6.174-6.15-3.403.007-6.156 2.771-6.15 6.174M8 12.008a4 4 0 1 1 4.008 3.992A4 4 0 0 1 8 12.008",
  facebook: "M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.522 3.667h-3.397v8.276C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647",
  youtube: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z",
  tiktok: "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z",
};

const labels: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube",
  tiktok: "TikTok",
};

export default function Footer({ onPage, onShopAll }: Props) {
  const [links, setLinks] = useState<SocialLinks>({});

  useEffect(() => {
    let cancelled = false;
    fetch("/api/storefront/social-links")
      .then((r) => r.json())
      .then((data) => { if (!cancelled) setLinks(data.links || {}); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const active = (Object.entries(links) as [string, string][]).filter(([, url]) => url);

  return (
    <footer style={{ background: "#0c1210", color: "#e8ebe9", padding: "64px 32px 32px", marginTop: 48 }}>
      <div style={{ maxWidth: 1200, margin: "0 auto", display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr 1fr", gap: 48 }}>
        <div>
          <div style={{ fontFamily: "Georgia, serif", fontSize: 28, fontWeight: 500, letterSpacing: "-0.02em", marginBottom: 12 }}>
            ZAYVI
          </div>
          <p style={{ fontSize: 14, lineHeight: 1.7, color: "#a8b0ac", maxWidth: 280, marginBottom: 20 }}>
            Everyday essentials, considered. Useful pieces for real life.
          </p>
          {active.length > 0 && (
            <div style={{ display: "flex", gap: 14 }}>
              {active.map(([platform, url]) => (
                <a key={platform} href={url} target="_blank" rel="noopener noreferrer" aria-label={labels[platform] || platform} style={iconLink}>
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
                    <path d={icons[platform] || ""} />
                  </svg>
                </a>
              ))}
            </div>
          )}
        </div>
        <div>
          <div style={heading}>Shop</div>
          <button type="button" onClick={onShopAll} style={link}>All products</button>
          <button type="button" onClick={onShopAll} style={link}>Collections</button>
          <button type="button" onClick={onShopAll} style={link}>New arrivals</button>
        </div>
        <div>
          <div style={heading}>Help</div>
          <button type="button" onClick={() => onPage("shipping")} style={link}>Shipping</button>
          <button type="button" onClick={() => onPage("returns")} style={link}>Returns</button>
          <button type="button" onClick={() => onPage("faqs")} style={link}>FAQs</button>
          <button type="button" onClick={() => onPage("contact")} style={link}>Contact</button>
        </div>
        <div>
          <div style={heading}>Company</div>
          <button type="button" onClick={() => onPage("about")} style={link}>About</button>
          <button type="button" onClick={() => onPage("privacy")} style={link}>Privacy</button>
          <button type="button" onClick={() => onPage("affiliate")} style={link}>Affiliate</button>
        </div>
      </div>
      <div style={{ maxWidth: 1200, margin: "48px auto 0", paddingTop: 24, borderTop: "1px solid #2a3330", fontSize: 12, color: "#7a8480", display: "flex", justifyContent: "space-between" }}>
        <span>© {new Date().getFullYear()} ZAYVI</span>
        <span>Preview store</span>
      </div>
    </footer>
  );
}

const heading: CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "#c5ccc8",
  marginBottom: 16,
};

const link: CSSProperties = {
  display: "block",
  background: "none",
  border: "none",
  padding: "6px 0",
  fontSize: 14,
  color: "#d0d6d3",
  cursor: "pointer",
  textAlign: "left",
};

const iconLink: CSSProperties = {
  color: "#e8ebe9",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: 36,
  height: 36,
  borderRadius: "50%",
  border: "1px solid #3a4440",
};
