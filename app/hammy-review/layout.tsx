import type { Metadata } from "next";
import type { ReactNode } from "react";

// Private review storefront: never indexed, never cached.
export const metadata: Metadata = {
  title: "Hammy Store (private review)",
  robots: { index: false, follow: false, nocache: true, noarchive: true, nosnippet: true },
};

export default function HammyReviewLayout({ children }: { children: ReactNode }) {
  return children;
}
