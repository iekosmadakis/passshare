import type { Metadata } from 'next'

/**
 * Keeps share pages out of search indexes (the X-Robots-Tag HTTP header is also
 * set in next.config.ts). Crawlers can't burn a secret regardless: retrieval is
 * a POST behind an explicit button click.
 */
export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true,
    noimageindex: true,
    nocache: true,
  },
  openGraph: {
    title: 'PassShare - Secure Password',
    description: 'A secure, one-time password has been shared with you.',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'PassShare - Secure Password',
    description: 'A secure, one-time password has been shared with you.',
  },
}

export default function ShareLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <>{children}</>
}
