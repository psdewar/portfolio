const withBundleAnalyzer = require("@next/bundle-analyzer")({
  enabled: process.env.ANALYZE === "true",
});

/** @type {import('next').NextConfig} */
const chromiumBin = ["node_modules/@sparticuz/chromium/bin/**"];
const posterAssets = [
  "public/Jan23OpenMicNight-08_Original.jpg",
  "public/lyrist-trademark-white.png",
  "public/images/home/**",
  "public/fonts/**",
  "public/*.webp",
  "public/*.png",
];
const posterBundle = [...chromiumBin, ...posterAssets];

const nextConfig = {
  allowedDevOrigins: ["dev.peytspencer.com"],
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core"],
  outputFileTracingIncludes: {
    "/api/og/rsvp": posterBundle,
    "/api/og/rsvp/*": posterBundle,
    "/api/poster": posterBundle,
    "/api/poster/*": posterBundle,
    "/api/pamphlet": posterBundle,
    "/api/sign/*": chromiumBin,
    "/api/qr": ["public/images/printouts/**"],
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "distrokid.com" },
      { protocol: "https", hostname: "distrokid.imgix.net" },
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
      { protocol: "https", hostname: "assets.peytspencer.com" },
      { protocol: "https", hostname: "media.peytspencer.com" },
    ],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
        ],
      },
      {
        source: "/api/(.*)",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
  redirects() {
    const pressRedirect = {
      source: "/press",
      destination: "https://lyrist.app/records/peyt-spencer",
      permanent: true,
    };

    const aliasRedirects = [
      { source: "/merch", destination: "/shop", permanent: false },
      { source: "/music", destination: "/listen", permanent: true },
      { source: "/lessons", destination: "/learn", permanent: true },
      { source: "/songs", destination: "/listen", permanent: true },
      { source: "/tracks", destination: "/listen", permanent: true },
      { source: "/journey", destination: "/support", permanent: true },
      { source: "/join", destination: "/support", permanent: true },
      { source: "/subscribe", destination: "/support", permanent: true },
      { source: "/membership", destination: "/support", permanent: true },
      { source: "/patreon", destination: "/support", permanent: false },
      { source: "/shows", destination: "/live", permanent: true },
      { source: "/events", destination: "/live", permanent: true },
      { source: "/concert", destination: "/live", permanent: true },
      { source: "/concerts", destination: "/live", permanent: true },
      { source: "/sponsor/confirm/:slug", destination: "/book/:slug", permanent: true },
      { source: "/host", destination: "/book", permanent: true },
      { source: "/host/:slug*", destination: "/book/:slug*", permanent: true },
      { source: "/fund/carolinas", destination: "/fund/south-carolina", permanent: true },
      { source: "/fund/sc", destination: "/fund/south-carolina", permanent: true },
      { source: "/api/og/fund/carolinas", destination: "/api/og/fund/south-carolina", permanent: true },
      // Screenshot routes that links shared earlier still point at.
      { source: "/api/og/fund", destination: "/og/support.jpg", permanent: true },
      ...["book", "listen", "live", "shop", "sign", "support"].map((name) => ({
        source: `/api/og/${name}`,
        destination: `/og/${name}.jpg`,
        permanent: true,
      })),
      {
        source: "/2025/singles-and-16s",
        destination: "/api/download/pack?file=singles-16s-2025",
        permanent: false,
      },
    ];

    return [pressRedirect, ...aliasRedirects];
  },
  async rewrites() {
    return [
      {
        source: "/resume",
        destination: "/resume.pdf",
      },
      {
        source: "/peer-reviews",
        destination: "/peer-reviews.pdf",
      },
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ];
  },
  // This is required to support PostHog trailing slash API requests
  skipTrailingSlashRedirect: true,
  turbopack: {},
};

module.exports = withBundleAnalyzer(nextConfig);
