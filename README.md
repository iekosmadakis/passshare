# PassShare - Secure Password Sharing

A modern, enterprise-grade password sharing application built with security-first principles. PassShare enables secure, one-time password sharing through client-side encryption and ephemeral links that automatically self-destruct after access.

## 🔒 Security Architecture

PassShare implements a **zero-knowledge security model** where the server never has access to unencrypted passwords or encryption keys, ensuring maximum security for sensitive data transmission.

### Core Security Features

- **Client-Side AES-256-GCM Encryption**: All passwords are encrypted in the browser using the Web Crypto API before transmission
- **Zero-Knowledge Server**: Encryption keys never leave the client; server only stores encrypted ciphertext
- **One-Time Access Links**: Each share link is destroyed immediately after a single access attempt
- **Automatic Expiration**: All links expire after 24 hours using Redis TTL for guaranteed cleanup
- **Rate Limiting**: Atomic (single Redis round-trip) rate limiting with separate counters per endpoint; IPv6 clients are bucketed by /64 so address rotation can't bypass it
- **CSRF Protection**: Fetch Metadata (`Sec-Fetch-Site`) and Origin validation on every API request
- **Destructive Retrieval Is a POST**: Link previews, crawlers, and URL scanners can't burn a secret just by touching its URL
- **Input Validation**: Byte-size limits enforced before request bodies are buffered, plus format validation on all inputs
- **Secure Headers**: Per-request nonce-based Content Security Policy on pages (`strict-dynamic`, no `unsafe-eval`) and a locked-down `default-src 'none'` policy on API responses, plus HSTS, X-Frame-Options, Referrer-Policy, Cross-Origin-Opener-Policy, and Cross-Origin-Resource-Policy
- **Key Hygiene**: The encryption key is removed from the address bar as soon as the share page reads it (a visit the browser already recorded in its history can still hold the full link until the secret is retrieved — retrieve promptly, or open links in a private window)

### Encryption Process

1. **Key Generation**: 256-bit AES-GCM key generated with `crypto.subtle.generateKey()`
2. **IV Generation**: Unique 96-bit initialization vector for each encryption
3. **AES-256-GCM Encryption**: Password encrypted with authenticated encryption
4. **Secure Storage**: Only IV + ciphertext stored on server with 24-hour TTL
5. **Key Embedding**: Encryption key embedded in URL fragment (never sent to server)
6. **Atomic Retrieval**: One-time access enforced through atomic GETDEL operations

## 🚀 Features

### Password Generation
- **Cryptographically Secure**: Uses `crypto.getRandomValues()` with rejection sampling for unbiased randomness
- **Customizable Length**: 8-64 character passwords with flexible character sets
- **Real-Time Strength Analysis**: Visual feedback on password complexity
- **Copy to Clipboard**: One-click copying; copied passwords are cleared from the clipboard after 60 seconds (best effort)

### Secure Sharing
- **QR Code Generation**: Easy mobile sharing with embedded encryption keys
- **Shareable URLs**: Clean, user-friendly links with security intact
- **Access Notifications**: Clear feedback when links are accessed or expired
- **Mobile Responsive**: Optimized experience across all devices

### User Experience
- **Dark/Light Mode**: System-aware theme switching with manual override
- **Accessibility**: Keyboard navigable, with labelled controls for screen readers
- **Toast Notifications**: Real-time feedback for all user actions

> JavaScript is required: encryption and decryption happen entirely in the
> browser, so the app cannot function without it.

## 🔧 Environment Variables

See [`.env.example`](.env.example) for the full annotated list.

Required — one complete Redis (Upstash REST) credential pair:

```env
# Injected by a migrated Vercel KV store or the "Upstash for Redis" integration
KV_REST_API_URL=https://...
KV_REST_API_TOKEN=...

# ...or, for a database created in the Upstash console:
# UPSTASH_REDIS_REST_URL=https://...
# UPSTASH_REDIS_REST_TOKEN=...
```

Optional:

```env
# Extra origins accepted by the CSRF check (comma-separated, scheme included).
# Only needed behind a proxy that rewrites the Host header.
ALLOWED_ORIGINS=https://passshare.example.com
```

> The API **fails closed**: if the Redis variables are missing or Redis is
> unreachable, requests are rejected with `503` rather than served unthrottled.

## 🏗️ Local Development

Requires **Node.js 26** (see `engines` in `package.json`). Sharing and retrieving
need a Redis database: copy `.env.example` to `.env.local` and fill in the
credentials (a free Upstash database works).

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Start production server
npm run start

# Lint (not run by `npm run build` since Next.js 16)
npm run lint

# Type checking
npm run type-check
```

## 📦 Production Deployment

1. **Deploy to Vercel**: Connect your GitHub repository to Vercel
2. **Add Redis**: Install the **Upstash for Redis** integration from the Vercel Marketplace (an existing Vercel KV store has already been migrated to Upstash and keeps its `KV_REST_API_*` variables)
3. **Configure Environment Variables**: Make sure one Redis credential pair is set (see above)
4. **Verify Deployment**: Test password generation and sharing functionality

**Browser support**: current versions of Chrome, Edge, Firefox, and Safari (Safari 16.4+, Chrome 111+, Firefox 128+).

## 🔍 Security Considerations

### What We Protect Against
- **Server Compromise**: Zero-knowledge architecture limits exposure
- **Man-in-the-Middle**: HTTPS and integrity verification
- **Replay Attacks**: One-time use and automatic expiration
- **Brute Force**: Rate limiting and secure key generation
- **CSRF Attacks**: Origin validation on all state-changing requests
- **Data Leaks**: No sensitive data stored in logs or databases

### Threat Model
PassShare is designed for sharing passwords between trusted parties over untrusted channels. It protects against passive surveillance and server compromise but assumes endpoint security.


## 📄 License

This project is licensed under the **GNU General Public License v3.0 (GPLv3)**.

Copyright (c) 2026 Ioannis E. Kosmadakis

This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.

You should have received a copy of the GNU General Public License along with this program. If not, see <https://www.gnu.org/licenses/>.