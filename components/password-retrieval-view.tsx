"use client"

import * as React from "react"
import { Copy, Eye, EyeOff, Shield, TriangleAlert } from "lucide-react"
import {
  importKey,
  decrypt,
  separateIvAndCiphertext,
  base64UrlDecode
} from "@/lib/crypto"
import { copyToClipboard } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useToast } from "@/components/ui/use-toast"

interface RetrievalError {
  message: string
  /** True when the secret is still live on the server, so trying again can work. */
  retryable: boolean
}

/** Errors whose status means the secret is gone (or the link can never work). */
const FINAL_ERRORS: Record<number, string> = {
  400: "This share link is invalid.",
  404: "This secret was not found. It may have already been viewed, or the link has expired.",
}

/** Errors that happen before the secret is consumed, so it is still retrievable. */
const RETRYABLE_ERRORS: Record<number, string> = {
  429: "Too many requests. Please wait a minute and try again.",
  503: "The service is temporarily unavailable. Please try again in a moment.",
}

interface PasswordRetrievalViewProps {
  secretId: string
  encryptionKey: string
  /** Called once the secret can no longer be retrieved (success or permanent failure). */
  onConsumed: () => void
}

export function PasswordRetrievalView({ secretId, encryptionKey, onConsumed }: PasswordRetrievalViewProps) {
  const [password, setPassword] = React.useState<string>("")
  const [isRevealed, setIsRevealed] = React.useState(false)
  const [isLoading, setIsLoading] = React.useState(false)
  const [error, setError] = React.useState<RetrievalError | null>(null)
  const { toast } = useToast()

  const fail = (message: string, retryable: boolean) => {
    if (!retryable) onConsumed()
    setError({ message, retryable })
    toast({ title: "Error", description: message, variant: "destructive" })
  }

  const retrievePassword = async () => {
    if (password || isLoading) return

    setIsLoading(true)
    setError(null)

    try {
      let response: Response
      try {
        // POST because retrieval is destructive — see the route handler comment.
        response = await fetch(`/api/retrieve/${secretId}`, { method: "POST" })
      } catch {
        return fail("Network error. Check your connection and try again.", true)
      }

      if (!response.ok) {
        const final = FINAL_ERRORS[response.status]
        return final
          ? fail(final, false)
          : fail(RETRYABLE_ERRORS[response.status] ?? "Failed to retrieve the secret. Please try again.", true)
      }

      // The secret is GETDEL'd server-side before we get here, so a decrypt
      // failure (e.g. a key mangled in transit) means it is already consumed.
      let decryptedPassword: string
      try {
        const { encryptedData } = await response.json()
        const cryptoKey = await importKey(encryptionKey)
        const { iv, ciphertext } = separateIvAndCiphertext(base64UrlDecode(encryptedData))
        decryptedPassword = await decrypt(ciphertext, iv, cryptoKey)
      } catch {
        return fail(
          "Decryption failed — the link may be corrupted or the key is incorrect. This one-time secret has now been consumed.",
          false
        )
      }

      onConsumed()
      setPassword(decryptedPassword)
      toast({
        title: "Success!",
        description: "Password retrieved and decrypted successfully.",
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleCopyPassword = async () => {
    if (!password) return

    const success = await copyToClipboard(password, 60_000)
    toast({
      title: success ? "Copied!" : "Error",
      description: success ? "Password copied to clipboard." : "Failed to copy password to clipboard.",
      variant: success ? "default" : "destructive",
    })
  }

  if (error) {
    return (
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <TriangleAlert className="h-5 w-5" />
            Error
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4">
            <p className="text-sm text-destructive">{error.message}</p>
          </div>
          {error.retryable && (
            <Button onClick={retrievePassword} disabled={isLoading} className="w-full">
              {isLoading ? "Retrieving..." : "Try Again"}
            </Button>
          )}
        </CardContent>
      </Card>
    )
  }

  if (!password) {
    return (
      <Card className="w-full max-w-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Secure Password Access
          </CardTitle>
          <CardDescription>
            Click to retrieve and decrypt the shared password. This can only be done once.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            onClick={retrievePassword}
            disabled={isLoading}
            className="w-full"
            size="lg"
          >
            {isLoading ? "Retrieving..." : "Access Secret Password"}
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="w-full max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-green-600">
          <Shield className="h-5 w-5" />
          Password Retrieved
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2">
          <Input
            type={isRevealed ? "text" : "password"}
            value={password}
            readOnly
            aria-label="Retrieved password"
            className="font-mono"
            spellCheck={false}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            data-1p-ignore
            data-lpignore="true"
          />
          <Button
            variant="outline"
            size="icon"
            onClick={() => setIsRevealed(!isRevealed)}
            title={isRevealed ? "Hide password" : "Show password"}
            aria-label={isRevealed ? "Hide password" : "Show password"}
          >
            {isRevealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={handleCopyPassword}
            title="Copy password"
            aria-label="Copy password"
          >
            <Copy className="h-4 w-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
