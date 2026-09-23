import { NextRequest, NextResponse } from 'next/server'

/**
 * Emits a per-request, nonce-based Content-Security-Policy on every response.
 *
 * script-src uses 'strict-dynamic' + a fresh nonce, so only scripts this app
 * explicitly trusts (Next's own bootstrap, which inherits the nonce) can run.
 * 'unsafe-eval' is dev-only (React Fast Refresh) and never ships to production.
 * This keeps script-src a real XSS containment boundary for the pages that
 * handle the decryption key and the plaintext password.
 */
export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID())
  const isDev = process.env.NODE_ENV === 'development'

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join('; ')

  // Next reads the nonce from the CSP on the *request* headers and applies it to
  // its inline scripts; x-nonce is exposed so the theme script can be nonced too.
  // Both are set (not appended), so client-supplied values are always replaced.
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set('x-nonce', nonce)
  requestHeaders.set('Content-Security-Policy', csp)

  const response = NextResponse.next({ request: { headers: requestHeaders } })
  response.headers.set('Content-Security-Policy', csp)
  return response
}

export const config = {
  // Everything except static assets — including /api, so that even the HTML
  // 404 page served for an unknown /api/* URL carries the CSP.
  matcher: ['/((?!_next/static|favicon.ico|icon.png).*)'],
}
