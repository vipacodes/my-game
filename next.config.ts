import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pg must stay outside the bundle so it runs as a normal Node module.
  serverExternalPackages: ["pg"],
};

export default nextConfig;