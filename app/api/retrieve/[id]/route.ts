import { NextRequest, NextResponse } from 'next/server';
import { retrieveAndDeleteSecret } from '@/lib/kv';
import { errorResponse, guardRequest } from '@/lib/request';
import { secretIdSchema } from '@/lib/schemas';

const RATE_LIMIT = 20;
const RATE_WINDOW_SECONDS = 60;

/**
 * POST, not GET: retrieval is destructive (atomic GETDEL — the secret is gone
 * afterwards), so it must not sit behind a safe/idempotent method. As a GET it
 * could be burned by anything that merely *touches* the URL — link prefetchers,
 * crawlers, chat/link-preview unfurlers, antivirus and mail URL scanners, or a
 * cross-origin <img src>. POST is not issued by any of those.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    // Validate the id before rate limiting, so malformed ids don't use quota.
    const parsedId = secretIdSchema.safeParse(id);
    if (!parsedId.success) {
      return NextResponse.json({ error: 'Invalid secret ID format' }, { status: 400 });
    }

    const guard = await guardRequest(request, 'retrieve', RATE_LIMIT, RATE_WINDOW_SECONDS);
    if (guard.response) return guard.response;

    const encryptedData = await retrieveAndDeleteSecret(parsedId.data);
    if (!encryptedData) {
      return NextResponse.json(
        { error: 'Secret not found or already accessed' },
        { status: 404, headers: guard.headers }
      );
    }

    return NextResponse.json(
      { encryptedData },
      {
        headers: {
          ...guard.headers,
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          'Pragma': 'no-cache',
        },
      }
    );
  } catch (error) {
    return errorResponse('api/retrieve', error);
  }
}
