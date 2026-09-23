import { NextRequest, NextResponse } from 'next/server';
import { storeSecret } from '@/lib/kv';
import { MAX_ENCRYPTED_DATA_LENGTH } from '@/lib/constants';
import {
  BODY_TOO_LARGE,
  declaredLengthExceeds,
  errorResponse,
  guardRequest,
  readBoundedText,
} from '@/lib/request';
import { shareSecretSchema } from '@/lib/schemas';

const RATE_LIMIT = 10;
const RATE_WINDOW_SECONDS = 60;

/**
 * Hard ceiling on the raw request body, enforced before we buffer or parse it.
 * The schema caps encryptedData itself, but that only runs after the body has
 * been read. Generous headroom over the JSON envelope around the ciphertext.
 */
const MAX_BODY_BYTES = MAX_ENCRYPTED_DATA_LENGTH + 1024;

const tooLarge = () => NextResponse.json({ error: 'Request body too large' }, { status: 413 });
const invalid = () => NextResponse.json({ error: 'Invalid request data' }, { status: 400 });

export async function POST(request: NextRequest) {
  try {
    // Header-only precheck first, so an obviously oversized payload costs us
    // nothing — not even a Redis round-trip for the rate limiter.
    if (declaredLengthExceeds(request, MAX_BODY_BYTES)) {
      return tooLarge();
    }

    const guard = await guardRequest(request, 'share', RATE_LIMIT, RATE_WINDOW_SECONDS);
    if (guard.response) return guard.response;

    const rawBody = await readBoundedText(request, MAX_BODY_BYTES);
    if (rawBody === BODY_TOO_LARGE) {
      return tooLarge();
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return invalid();
    }

    const parsed = shareSecretSchema.safeParse(body);
    if (!parsed.success) {
      return invalid();
    }

    const secretId = await storeSecret(parsed.data.encryptedData);
    return NextResponse.json({ id: secretId }, { status: 201, headers: guard.headers });
  } catch (error) {
    return errorResponse('api/share', error);
  }
}
