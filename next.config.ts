import type { NextConfig } from "next";
import { headerOptionsFromEnv, securityHeaders } from "./lib/security/headers";

const nextConfig: NextConfig = {
  // Framework defaults: Cache Components and Partial Prefetching stay off (D-06).
  // create-next-app 16.4 switches them on; CAN2GO doesn't need them.

  // Security headers on every response, CSP included (plan §12, D-09).
  // Fixed at build time: rebuild after changing NEXT_PUBLIC_SUPABASE_URL.
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders(headerOptionsFromEnv(process.env)) }];
  },
  poweredByHeader: false,

  // forbidden() and app/forbidden.tsx: the 403 page for refused /staff requests
  // keeps its HTTP 403 status through the proxy.ts rewrite (D-17).
  experimental: {
    authInterrupts: true,
  },
  // No floating Next.js badge in development: it covers parts of the /dev/ui screenshots.
  devIndicators: false,

  // Tailwind CSS v4 runs as a Turbopack loader on every .css file (D-08).
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
