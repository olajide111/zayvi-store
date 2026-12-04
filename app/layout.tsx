import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { indexingAllowed, resolveSiteOrigin, robotsDirective } from "@/lib/seo/site";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteOrigin = resolveSiteOrigin(process.env);

export const metadata: Metadata = {
  ...(siteOrigin ? { metadataBase: new URL(siteOrigin) } : {}),
  // Not indexed unless this is the live production site and the owner switched indexing on.
  robots: robotsDirective({ path: "/", indexing: indexingAllowed(process.env) }),
  title: "ZAYVI — Global Commerce",
  description:
    "A market-aware commerce platform for retailers, suppliers and shoppers.",
  openGraph: {
    title: "ZAYVI — Travel & Daily Essentials",
    description: "Market-aware commerce, supplier intelligence and flexible storefronts.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
