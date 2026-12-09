import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pg must stay outside the bundle so it runs as a normal Node module.
  serverExternalPackages: ["pg"],
  experimental: {
    // Client router cache: revisiting a page within the window is instant,
    // while dynamic data still refreshes on navigation.
    staleTimes: { dynamic: 30, static: 300 },
  },
  async headers() {
    return [
      {
        // Game artwork + logo rarely change: cache hard at the edge/browser,
        // revalidate in the background instead of refetching every visit.
        source: "/games/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
      {
        source: "/nuzek-logo.svg",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
    ];
  },
};

export default nextConfig;
