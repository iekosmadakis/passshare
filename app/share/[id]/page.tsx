"use client"

import * as React from "react"
import { useParams } from "next/navigation"
import { TriangleAlert } from "lucide-react"
import { base64UrlDecode } from "@/lib/crypto"
import { PasswordRetrievalView } from "@/components/password-retrieval-view"
import { PageShell } from "@/components/page-shell"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

interface ErrorCardProps {
  title: string
  description: string
  hint: string
  message?: string
}

function ErrorCard({ title, description, hint, message }: ErrorCardProps) {
  return (
    <Card className="w-full max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-destructive">
          <TriangleAlert className="h-5 w-5" />
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {message && <p className="text-sm text-destructive">{message}</p>}
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>
      </CardContent>
    </Card>
  )
}

const INVALID_LINK = {
  title: "Invalid Link",
  description: "The share link is invalid or malformed.",
  hint: "Please check the link and try again, or contact the person who shared it with you.",
}

function LoadingCard() {
  return (
    <Card className="w-full max-w-2xl">
      <CardHeader>
        <CardTitle>Loading...</CardTitle>
        <CardDescription>Validating share link...</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      </CardContent>
    </Card>
  )
}

const KEY_STORAGE_PREFIX = "passshare-key:"
/** Replaces the stashed key once the secret is gone, so a reload can say so. */
const CONSUMED_MARKER = "consumed"

export default function SharePage() {
  const params = useParams()
  const secretId = params.id as string
  const [encryptionKey, setEncryptionKey] = React.useState<string>("")
  const [error, setError] = React.useState<string>("")
  const [consumed, setConsumed] = React.useState(false)

  React.useEffect(() => {
    const storageKey = secretId ? KEY_STORAGE_PREFIX + secretId : ""
    let hash = window.location.hash.slice(1)

    // Recover the key after an accidental reload: sessionStorage is tab-scoped
    // and never synced to the browser-vendor cloud or written to history.
    if (!hash && storageKey) {
      try {
        hash = sessionStorage.getItem(storageKey) ?? ""
      } catch {
        /* sessionStorage unavailable — fall through to the missing-key error */
      }
      if (hash === CONSUMED_MARKER) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL fragment and sessionStorage only exist client-side
        setConsumed(true)
        return
      }
    }

    if (!hash) {
      setError("Invalid share link: Missing encryption key")
      return
    }

    try {
      const keyBuffer = base64UrlDecode(hash)
      if (keyBuffer.byteLength !== 32) {
        throw new Error("Invalid key length")
      }
      if (storageKey) {
        try {
          sessionStorage.setItem(storageKey, hash)
        } catch {
          /* best-effort persistence; the key still lives in component state */
        }
      }
      setEncryptionKey(hash)

      // Strip the key from the address bar and the current history entry, so it
      // isn't on screen or restored with the tab. This can't erase a visit the
      // browser already recorded: history may keep the full link until the
      // secret is retrieved (after which the link is useless).
      if (window.location.hash) {
        window.history.replaceState(
          null,
          "",
          window.location.pathname + window.location.search
        )
      }
    } catch {
      setError("Invalid share link: Malformed encryption key")
    }
  }, [secretId])

  // Once the secret is gone, overwrite the stashed key with a marker: the key
  // material is dropped, and a reload shows "already retrieved". The key is
  // kept after retryable errors, so a reload can retry while the secret is live.
  const handleConsumed = React.useCallback(() => {
    try {
      sessionStorage.setItem(KEY_STORAGE_PREFIX + secretId, CONSUMED_MARKER)
    } catch {
      /* sessionStorage unavailable — nothing was stored */
    }
  }, [secretId])

  const content = (() => {
    if (!secretId) {
      return <ErrorCard {...INVALID_LINK} />
    }
    if (consumed) {
      return (
        <ErrorCard
          title="Already Retrieved"
          description="This secret has already been retrieved or is no longer available."
          hint="If you still need it, ask the person who shared it to send a new link."
        />
      )
    }
    if (error) {
      return <ErrorCard {...INVALID_LINK} message={error} />
    }
    if (!encryptionKey) {
      return <LoadingCard />
    }
    return (
      <PasswordRetrievalView
        secretId={secretId}
        encryptionKey={encryptionKey}
        onConsumed={handleConsumed}
      />
    )
  })()

  return (
    <PageShell>
      <main className="flex justify-center">{content}</main>
    </PageShell>
  )
}
