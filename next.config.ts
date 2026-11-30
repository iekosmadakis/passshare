import type { NextConfig } from 'next'

const securityHeaders = [
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY',
  },
  {
    // no-referrer: share URLs carry the decryption key in the fragment.
    // Fragments are never sent in Referer, but this also stops the secret
    // *id* in the path leaking to any third-party origin the user visits.
    key: 'Referrer-Policy',
    value: 'no-referrer',
  },
  {
    // Vercel already sets HSTS at the edge; declaring it here keeps the
    // guarantee if the app is ever hosted elsewhere. No 'preload' — that
    // is an irreversible commitment for the apex domain.
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
  {
    // Process-isolate the document; severs window.opener for cross-origin links
    // and mitigates Spectre-class side-channel attacks.
    key: 'Cross-Origin-Opener-Policy',
    value: 'same-origin',
  },
  {
    // Prevents other sites from embedding our resources (no-cors fetches, <img>, etc.).
    key: 'Cross-Origin-Resource-Policy',
    value: 'same-origin',
  },
  // Content-Security-Policy is set per request (with a nonce) in proxy.ts for
  // pages, and statically for /api/* below.
]

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Don't let `next dev` generate AGENTS.md / CLAUDE.md in the project root.
  agentRules: false,
  // This app never uses next/image (the QR code is a plain <img> with a data URL),
  // so turn the optimizer off: Next's server then answers /_next/image with a 404
  // and never decodes images with sharp/libvips. On Vercel that route is handled by
  // Vercel's image service instead, which (with no remotePatterns) only resizes
  // images from this app itself, never third-party URLs.
  images: { unoptimized: true },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
      {
        // API routes are outside proxy.ts (see its matcher). Their JSON
        // responses never render, so the policy lets nothing load at all.
        source: '/api/:path+',
        headers: [{ key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'" }],
      },
      {
        // Share links must never be indexed or cached by crawlers.
        source: '/share/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive, nosnippet' }],
      },
    ]
  },
}

export default nextConfig
