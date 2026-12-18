import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Loaded from node_modules at runtime: PGlite ships WASM and data files
  // that must not go through the bundler.
  serverExternalPackages: ['@electric-sql/pglite'],
  images: {
    formats: ['image/avif', 'image/webp'],
  },
};

export default nextConfig;
