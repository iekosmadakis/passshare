import 'server-only';
import { Redis } from '@upstash/redis';
import { nanoid } from 'nanoid';
import { SECRET_ID_LENGTH, SECRET_TTL_SECONDS } from '@/lib/constants';

/** Upper bound for a single Redis REST call, including the client's retries. */
const REDIS_TIMEOUT_MS = 8000;

/**
 * Raised when Redis is unreachable, misconfigured, or answers unexpectedly.
 * Routes map it to 503 — the request is still denied (fail closed), but the
 * user is told the truth instead of a misleading 404 or 429.
 */
export class StorageUnavailableError extends Error {
  constructor(cause: unknown) {
    super('Storage unavailable', { cause });
    this.name = 'StorageUnavailableError';
  }
}

let client: Redis | undefined;

/**
 * Created lazily so `next build` needs no credentials. Accepts either
 * credential pair as a whole — UPSTASH_REDIS_REST_* (Upstash console) or
 * KV_REST_API_* (a migrated Vercel KV store / the Vercel Marketplace
 * integration) — and never mixes a URL from one with a token from the other.
 */
function redis(): Redis {
  if (client) return client;

  const env = process.env;
  const [url, token] =
    env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN
      ? [env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN]
      : [env.KV_REST_API_URL, env.KV_REST_API_TOKEN];
  if (!url || !token) {
    // A distinct name, so production logs (which record only the error class)
    // tell a misconfigured deployment apart from an outage.
    const error = new Error('Redis REST credentials are not configured');
    error.name = 'RedisNotConfiguredError';
    throw error;
  }

  client = new Redis({
    url,
    token,
    // Values are JSON-encoded and validated here, not by the client.
    automaticDeserialization: false,
    enableAutoPipelining: false,
    enableTelemetry: false,
    retry: { retries: 2 },
    // Must be a function: a static AbortSignal makes an aborted call resolve
    // to null instead of throwing, which would turn into a fail-open path.
    signal: () => AbortSignal.timeout(REDIS_TIMEOUT_MS),
  });
  return client;
}

async function run<T>(operation: (redis: Redis) => Promise<T>): Promise<T> {
  try {
    return await operation(redis());
  } catch (error) {
    throw new StorageUnavailableError(error);
  }
}

interface StoredSecret {
  encryptedData: string;
}

function isStoredSecret(value: unknown): value is StoredSecret {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as StoredSecret).encryptedData === 'string'
  );
}

/** Stores ciphertext under a fresh id with the link TTL and returns the id. */
export async function storeSecret(encryptedData: string): Promise<string> {
  const secretId = nanoid(SECRET_ID_LENGTH);
  const value: StoredSecret = { encryptedData };
  await run((r) => r.setex(`secret:${secretId}`, SECRET_TTL_SECONDS, JSON.stringify(value)));
  return secretId;
}

/**
 * Atomically reads and deletes a secret (one-time access). Returns null when it
 * is missing or malformed; storage failures throw StorageUnavailableError so a
 * live secret is never reported as "already accessed" during an outage.
 */
export async function retrieveAndDeleteSecret(secretId: string): Promise<string | null> {
  const raw = await run((r) => r.getdel<string>(`secret:${secretId}`));
  if (typeof raw !== 'string') return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    return isStoredSecret(parsed) ? parsed.encryptedData : null;
  } catch {
    return null;
  }
}

export type RateLimitType = 'share' | 'retrieve';

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetTime: number;
}

/**
 * Fixed-window counter in one atomic round-trip: INCR, then start the window
 * if the key has no TTL yet. The shebang opts into Upstash's per-key locking;
 * a plain EVAL would take a database-wide lock on every rate-limit check.
 */
const RATE_LIMIT_SCRIPT = `#!lua flags=allow-key-locking
local current = redis.call('INCR', KEYS[1])
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}`;

/** Throws StorageUnavailableError when Redis fails, so callers deny the request. */
export async function checkRateLimit(
  identifier: string,
  type: RateLimitType,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const key = `rate_limit:${type}:${identifier}`;
  const reply = await run((r) => r.eval<[number], unknown>(RATE_LIMIT_SCRIPT, [key], [windowSeconds]));

  if (!Array.isArray(reply) || !Number.isInteger(reply[0]) || !Number.isInteger(reply[1])) {
    throw new StorageUnavailableError(new Error('Unexpected rate-limit reply'));
  }
  const [count, ttl] = reply as [number, number];

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    resetTime: Date.now() + (ttl > 0 ? ttl : windowSeconds) * 1000,
  };
}
