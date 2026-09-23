"use client"

import * as React from "react"
import { Shield } from "lucide-react"
import {
  generateKey,
  exportKey,
  encrypt,
  combineIvAndCiphertext,
  base64UrlEncode
} from "@/lib/crypto"
import { SECRET_TTL_SECONDS } from "@/lib/constants"
import { PageShell } from "@/components/page-shell"
import { PasswordGeneratorForm } from "@/components/password-generator-form"
import { ShareLinkDisplay } from "@/components/share-link-display"
import { useToast } from "@/components/ui/use-toast"

const SHARE_ERRORS: Record<number, string> = {
  413: "The password is too large to share.",
  429: "Rate limit exceeded. Please try again later.",
  503: "The service is temporarily unavailable. Please try again in a moment.",
}

export default function HomePage() {
  const [shareUrl, setShareUrl] = React.useState<string>("")
  const { toast } = useToast()

  const handleShare = async (password: string) => {
    try {
      const key = await generateKey()
      const keyString = await exportKey(key)
      const { ciphertext, iv } = await encrypt(password, key)

      const combined = combineIvAndCiphertext(iv, ciphertext)
      const encryptedData = base64UrlEncode(combined)

      const response = await fetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ encryptedData }),
      }).catch(() => {
        throw new Error('Network error. Check your connection and try again.')
      })

      if (!response.ok) {
        throw new Error(SHARE_ERRORS[response.status] ?? 'Failed to create share link')
      }

      const { id } = await response.json()
      const url = `${window.location.origin}/share/${id}#${keyString}`

      setShareUrl(url)

      toast({
        title: "Success!",
        description: "Secure share link created successfully.",
      })
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : 'Failed to create share link',
        variant: "destructive",
      })
    }
  }

  return (
    <PageShell>
      <main className="flex flex-col items-center space-y-8">
        {!shareUrl ? (
          <>
            <div className="text-center space-y-4 max-w-2xl">
              <h2 className="text-4xl font-bold text-foreground">
                Share Passwords Securely
              </h2>
              <p className="text-lg text-muted-foreground">
                Generate strong passwords and share them via encrypted, one-time access links.
                Your passwords are encrypted client-side and never stored in plain text.
              </p>
            </div>

            <PasswordGeneratorForm onShare={handleShare} />

            <div className="grid md:grid-cols-3 gap-6 max-w-4xl w-full">
              <div className="text-center space-y-2">
                <div className="p-3 bg-green-100 dark:bg-green-900/20 rounded-full w-fit mx-auto">
                  <Shield className="h-6 w-6 text-green-600 dark:text-green-400" />
                </div>
                <h3 className="font-semibold">Client-Side Encryption</h3>
                <p className="text-sm text-muted-foreground">
                  Passwords are encrypted in your browser using AES-256-GCM before being sent to the server.
                </p>
              </div>

              <div className="text-center space-y-2">
                <div className="p-3 bg-blue-100 dark:bg-blue-900/20 rounded-full w-fit mx-auto">
                  <Shield className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                </div>
                <h3 className="font-semibold">One-Time Access</h3>
                <p className="text-sm text-muted-foreground">
                  Links are destroyed after a single access, ensuring maximum security.
                </p>
              </div>

              <div className="text-center space-y-2">
                <div className="p-3 bg-purple-100 dark:bg-purple-900/20 rounded-full w-fit mx-auto">
                  <Shield className="h-6 w-6 text-purple-600 dark:text-purple-400" />
                </div>
                <h3 className="font-semibold">Auto-Expiry</h3>
                <p className="text-sm text-muted-foreground">
                  All links automatically expire after {SECRET_TTL_SECONDS / 3600} hours for additional security.
                </p>
              </div>
            </div>
          </>
        ) : (
          <ShareLinkDisplay shareUrl={shareUrl} onClose={() => setShareUrl("")} />
        )}
      </main>

      <footer className="mt-16 text-center text-sm text-muted-foreground">
        <p>
          Built with security in mind. Your passwords are encrypted client-side and never stored in plain text.{' '}
          Want to see how it works? Review the full source code{' '}
          <a
            href="https://github.com/iekosmadakis/passshare"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline"
          >
            here
          </a>
          .
        </p>
        <p className="mt-2">
          Copyright (c) 2026 Ioannis E. Kosmadakis
        </p>
      </footer>
    </PageShell>
  )
}
