import type { NextConfig } from "next";

// Baseline browser protections for every response. Kept deliberately safe:
// no Content-Security-Policy yet (it needs a nonce plan and a report endpoint
// so it does not break checkout or the theme previews), and no preload or
// includeSubDomains on HSTS.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  // SAMEORIGIN keeps the same-site theme previews and gallery frames working.
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(self)" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
