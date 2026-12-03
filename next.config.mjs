/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  // Link-preview images read these at runtime (lib/og-card.tsx).
  outputFileTracingIncludes: {
    "/opengraph-image": ["./assets/fonts/*.woff"],
    "/w/[id]/opengraph-image": ["./assets/fonts/*.woff"],
  },
}

export default nextConfig
