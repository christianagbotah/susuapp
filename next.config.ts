import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  images: {
    // Manual screenshots are served with a cache-busting version query
    // (?v=...) — allow any query string for local images under /manual/,
    // keep the default (no query) for every other local source.
    localPatterns: [
      { pathname: "/manual/**" },
      { pathname: "/**", search: "" },
    ],
  },
};

export default nextConfig;
