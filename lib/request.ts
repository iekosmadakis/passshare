import 'server-only';
import { NextResponse } from 'next/server';
import { checkRateLimit, StorageUnavailableError, type RateLimitType } from '@/lib/kv';

// ---------------------------------------------------------------------------
// Bounded body reading
// ---------------------------------------------------------------------------

/** Sentinel returned when a body exceeds the allowed size. */
export const BODY_TOO_LARGE = Symbol('BODY_TOO_LARGE');

/**
 * True when the declared Content-Length already exceeds `maxBytes`. A cheap
 * header-only fast path; Content-Length may be absent (chunked) or lie, so
 * `readBoundedText` still enforces the limit on the actual bytes.
 */
export function declaredLengthExceeds(request: Request, maxBytes: number): boolean {
  const declared = request.headers.get('content-length');
  if (!declared) return false;
  const parsed = Number(declared);
  return Number.isFinite(parsed) && parsed > maxBytes;
}

/**
 * Reads a request body as text, aborting as soon as it exceeds `maxBytes`, so
 * an oversized payload is never fully buffered (unlike `request.json()`).
 */
export async function readBoundedText(
  request: Request,
  maxBytes: number
): Promise<string | typeof BODY_TOO_LARGE> {
  if (declaredLengthExceeds(request, maxBytes)) return BODY_TOO_LARGE;

  const reader = request.body?.getReader();
  if (!reader) return '';

  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return BODY_TOO_LARGE;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(joined);
}

// ---------------------------------------------------------------------------
// Client identity (rate-limit bucketing)
// ---------------------------------------------------------------------------

/**
 * Extracts a rate-limit bucket identifier from request headers in order of trust:
 * x-vercel-forwarded-for > x-real-ip > cf-connecting-ip > x-forwarded-for.
 * IPv6 sources are collapsed to their /64 prefix so a single allocation (a host
 * is routinely handed a whole /64) cannot rotate through 2^64 addresses to defeat
 * per-IP limits. IPv4 keeps full precision — including IPv4-mapped addresses
 * (::ffff:a.b.c.d), which is how a dual-stack Node server reports IPv4 peers.
 * Falls back to a fingerprint hash.
 */
function getClientIP(request: Request): string {
  const headerPriority = [
    'x-vercel-forwarded-for',
    'x-real-ip',
    'cf-connecting-ip',
    'x-forwarded-for',
  ];

  for (const header of headerPriority) {
    const value = request.headers.get(header);
    if (value) {
      const ip = value.split(',')[0].trim();
      if (isValidIP(ip)) {
        const mappedIPv4 = /^(?:::|(?:0{1,4}:){5})ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip)?.[1];
        if (mappedIPv4 && isValidIP(mappedIPv4)) return mappedIPv4;
        return ip.includes(':') ? ipv6Prefix64(ip) : ip;
      }
    }
  }

  // Fallback: consistent fingerprint to prevent shared rate-limit buckets
  const userAgent = request.headers.get('user-agent') || '';
  const acceptLang = request.headers.get('accept-language') || '';
  return `unknown:${simpleHash(userAgent + acceptLang)}`;
}

/**
 * Reduces an IPv6 address to its /64 network prefix (the first four hextets).
 * Expands :: compression and ignores any zone id or embedded-IPv4 tail (the
 * tail never falls inside the first 64 bits for routable addresses). Errs
 * toward coarser (stricter) bucketing on oddities.
 */
function ipv6Prefix64(ip: string): string {
  const addr = ip.split('%')[0];
  let head = addr;
  let tail = '';
  if (addr.includes('::')) {
    const parts = addr.split('::');
    head = parts[0];
    tail = parts[1] ?? '';
  }
  const headGroups = head ? head.split(':').filter(Boolean) : [];
  const tailGroups = tail ? tail.split(':').filter(Boolean) : [];
  const missing = Math.max(0, 8 - (headGroups.length + tailGroups.length));
  const full = [...headGroups, ...Array(missing).fill('0'), ...tailGroups];
  const prefix = full
    .slice(0, 4)
    .map((h) => (parseInt(h || '0', 16) || 0).toString(16))
    .join(':');
  return `${prefix}::/64`;
}

/** Validates IPv4 and IPv6 formats to prevent header injection */
function isValidIP(ip: string): boolean {
  if (!ip || ip.length > 45) return false;

  const ipv4 = /^(\d{1,3}\.){3}\d{1,3}$/;
  if (ipv4.test(ip)) {
    return ip.split('.').map(Number).every((n) => n >= 0 && n <= 255);
  }

  const ipv6 = /^([0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}$/;
  if (ipv6.test(ip)) return true;

  const ipv6v4 = /^([0-9a-fA-F]{0,4}:){2,6}(\d{1,3}\.){3}\d{1,3}$/;
  return ipv6v4.test(ip);
}

/** Non-cryptographic hash for rate-limit bucketing */
function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36);
}

// ---------------------------------------------------------------------------
// CSRF protection
// ---------------------------------------------------------------------------

const CROSS_ORIGIN_ERROR = 'Cross-origin requests are not allowed';

/**
 * Fetch Metadata is the primary gate: `Sec-Fetch-Site` is set by the browser and
 * is a forbidden header name, so page JavaScript cannot forge it. That is exactly
 * the threat CSRF is about — a victim's browser being weaponized by another site.
 * A non-browser client (curl) can of course send anything, but that is not CSRF:
 * it has no victim and gains nothing it could not do by calling the API directly.
 *
 * The Origin/Referer comparison below is only a fallback for pre-Fetch-Metadata
 * browsers. It deliberately does NOT consult `x-forwarded-host`: that header is
 * attacker-supplied, and deriving the *expected* origin from it while also
 * comparing against the attacker-supplied `Origin` makes the check tautological.
 * Set ALLOWED_ORIGINS when fronting the app with a proxy that rewrites Host.
 */
function validateOrigin(request: Request): string | null {
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite) {
    // 'none' = user-initiated (address bar); 'same-origin' = our own page.
    return secFetchSite === 'same-origin' || secFetchSite === 'none' ? null : CROSS_ORIGIN_ERROR;
  }

  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  let requestOrigin: string | null = null;
  try {
    requestOrigin = origin || (referer ? new URL(referer).origin : null);
  } catch {
    return 'Invalid origin header';
  }

  // No Fetch Metadata and no Origin/Referer at all: nothing to verify against.
  // Fail closed rather than assume same-origin.
  if (!requestOrigin) {
    return CROSS_ORIGIN_ERROR;
  }

  const host = request.headers.get('host');
  if (!host) {
    return 'Unable to verify request origin';
  }

  const allowed = new Set<string>([`https://${host}`, `http://${host}`]);
  for (const extra of (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)) {
    allowed.add(extra);
  }

  return allowed.has(requestOrigin) ? null : CROSS_ORIGIN_ERROR;
}

// ---------------------------------------------------------------------------
// Shared route plumbing
// ---------------------------------------------------------------------------

type GuardResult =
  | { response: NextResponse; headers?: never }
  | { response?: never; headers: Record<string, string> };

/**
 * Front door for the API routes: CSRF check, then the per-client rate limit.
 * Returns either an early response (403/429) or the rate-limit headers to
 * attach to the eventual response. Storage failures propagate as
 * StorageUnavailableError, so the request is denied (fail closed).
 */
export async function guardRequest(
  request: Request,
  type: RateLimitType,
  limit: number,
  windowSeconds: number
): Promise<GuardResult> {
  const originError = validateOrigin(request);
  if (originError) {
    return { response: NextResponse.json({ error: originError }, { status: 403 }) };
  }

  const rateLimit = await checkRateLimit(getClientIP(request), type, limit, windowSeconds);
  const headers = {
    'X-RateLimit-Limit': limit.toString(),
    'X-RateLimit-Remaining': rateLimit.remaining.toString(),
    'X-RateLimit-Reset': rateLimit.resetTime.toString(),
  };

  if (!rateLimit.allowed) {
    return {
      response: NextResponse.json(
        { error: 'Rate limit exceeded. Please try again later.', resetTime: rateLimit.resetTime },
        { status: 429, headers }
      ),
    };
  }

  return { headers };
}

/**
 * Maps an unexpected route error to a response and logs it. Upstash error
 * messages embed the full command (secret ids, ciphertext), so in production
 * only the error class is logged — never its message, stack, or the object.
 */
export function errorResponse(context: string, error: unknown): NextResponse {
  const storageDown = error instanceof StorageUnavailableError;
  const cause = storageDown ? error.cause : error;

  if (process.env.NODE_ENV === 'development') {
    console.error(`[${context}]`, cause);
  } else {
    const kind = cause instanceof Error ? cause.name : typeof cause;
    console.error(`[${context}] ${storageDown ? 'storage error' : 'unexpected error'}: ${kind}`);
  }

  return storageDown
    ? NextResponse.json({ error: 'Service temporarily unavailable. Please try again.' }, { status: 503 })
    : NextResponse.json({ error: 'Internal server error' }, { status: 500 });
}
