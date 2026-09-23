"use client"

import * as React from "react"
import { Copy, Eye, EyeOff, RefreshCw, Share2 } from "lucide-react"
import {
  generateSecurePassword,
  calculatePasswordStrength,
  DEFAULT_PASSWORD_OPTIONS,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  type PasswordOptions
} from "@/lib/password-generator"
import { MAX_PLAINTEXT_BYTES } from "@/lib/constants"
import { copyToClipboard } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { useToast } from "@/components/ui/use-toast"

const CHARACTER_TYPES = [
  ["Uppercase (A-Z)", "includeUppercase"],
  ["Lowercase (a-z)", "includeLowercase"],
  ["Numbers (0-9)", "includeNumbers"],
  ["Symbols (!@#$...)", "includeSymbols"],
] as const

/** Mirrors a typed password in the options, keeping the length within the slider's range. */
function optionsFromPassword(password: string): PasswordOptions {
  return {
    length: Math.min(MAX_PASSWORD_LENGTH, Math.max(MIN_PASSWORD_LENGTH, password.length)),
    includeUppercase: /[A-Z]/.test(password),
    includeLowercase: /[a-z]/.test(password),
    includeNumbers: /[0-9]/.test(password),
    includeSymbols: /[^a-zA-Z0-9]/.test(password),
  }
}

interface PasswordGeneratorFormProps {
  onShare: (password: string) => Promise<void>
}

export function PasswordGeneratorForm({ onShare }: PasswordGeneratorFormProps) {
  const [options, setOptions] = React.useState<PasswordOptions>(DEFAULT_PASSWORD_OPTIONS)
  const [password, setPassword] = React.useState<string>("")
  const [isRevealed, setIsRevealed] = React.useState(false)
  const [isSharing, setIsSharing] = React.useState(false)
  const { toast } = useToast()
  const id = React.useId()

  const strength = React.useMemo(() => {
    return password ? calculatePasswordStrength(password) : null
  }, [password])

  // The share limit is in UTF-8 bytes: emoji and non-Latin characters take several.
  const byteLength = React.useMemo(() => new TextEncoder().encode(password).length, [password])
  const isOverLimit = byteLength > MAX_PLAINTEXT_BYTES

  const regenerate = React.useCallback((opts: PasswordOptions) => {
    try {
      setPassword(generateSecurePassword(opts))
    } catch {
      toast({
        title: "Error",
        description: "Failed to generate password. Please check your options.",
        variant: "destructive",
      })
    }
  }, [toast])

  // The first password is generated after hydration, never during render:
  // rendering it on the server would put a password into the HTML response.
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only initial value; see above
    regenerate(DEFAULT_PASSWORD_OPTIONS)
  }, [regenerate])

  const updateOptions = (patch: Partial<PasswordOptions>) => {
    const next = { ...options, ...patch }
    setOptions(next)
    regenerate(next)
  }

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
    setPassword(value)
    if (value) setOptions(optionsFromPassword(value))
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

  const handleShare = async () => {
    if (!password || isOverLimit || isSharing) return
    setIsSharing(true)
    try {
      await onShare(password)
    } finally {
      setIsSharing(false)
    }
  }

  const enabledTypes = CHARACTER_TYPES.filter(([, key]) => options[key]).length

  return (
    <Card className="w-full max-w-2xl">
      <CardHeader>
        <CardTitle>Password Generator</CardTitle>
        <CardDescription>
          Generate a secure, cryptographically random password
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor={`${id}-password`} className="text-sm font-medium">Generated Password</label>
            {password.length > 0 && (
              <span className={`text-xs ${isOverLimit ? 'text-destructive' : 'text-muted-foreground'}`}>
                {byteLength.toLocaleString()} / {MAX_PLAINTEXT_BYTES.toLocaleString()} bytes
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <Input
              id={`${id}-password`}
              type={isRevealed ? "text" : "password"}
              value={password}
              className={`font-mono text-sm ${isOverLimit ? 'border-destructive' : ''}`}
              placeholder="Generate a password or type your own"
              onChange={handlePasswordChange}
              maxLength={MAX_PLAINTEXT_BYTES + 100}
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
              disabled={!password}
              title="Copy password"
              aria-label="Copy password"
            >
              <Copy className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => regenerate(options)}
              title="Generate new password"
              aria-label="Generate new password"
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>

          {strength && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Strength</span>
                <span className={`text-sm font-medium ${strength.color}`}>
                  {strength.label}
                </span>
              </div>
              <div className="w-full bg-secondary rounded-full h-2">
                <div
                  className={`h-2 rounded-full transition-all duration-300 ${
                    strength.score <= 1 ? 'bg-red-500' :
                    strength.score === 2 ? 'bg-orange-500' :
                    strength.score === 3 ? 'bg-yellow-500' :
                    'bg-green-500'
                  }`}
                  style={{ width: `${(strength.score / 4) * 100}%` }}
                />
              </div>
              <div className="text-xs text-muted-foreground">
                {strength.feedback.join(', ')}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <h3 className="text-sm font-medium">Options</h3>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm">Length</span>
              <span className="text-sm text-muted-foreground">{options.length}</span>
            </div>
            <Slider
              aria-label="Password length"
              value={[options.length]}
              onValueChange={([length]) => updateOptions({ length })}
              min={MIN_PASSWORD_LENGTH}
              max={MAX_PASSWORD_LENGTH}
              step={1}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {CHARACTER_TYPES.map(([label, key]) => (
              <div key={key} className="flex items-center justify-between">
                <label htmlFor={`${id}-${key}`} className="text-sm">{label}</label>
                <Switch
                  id={`${id}-${key}`}
                  checked={options[key]}
                  // At least one character type must stay selected.
                  disabled={options[key] && enabledTypes === 1}
                  onCheckedChange={(checked) => updateOptions({ [key]: checked })}
                />
              </div>
            ))}
          </div>
        </div>

        {isOverLimit && (
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-3">
            <p className="text-sm text-destructive">
              Password exceeds the maximum size of {MAX_PLAINTEXT_BYTES.toLocaleString()} bytes
              (emoji and non-Latin characters count as several bytes each).
              Please shorten it before sharing.
            </p>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-4">
          <Button onClick={() => regenerate(options)} className="flex-1">
            <RefreshCw className="h-4 w-4 mr-2" />
            Generate New
          </Button>
          <Button
            onClick={handleShare}
            disabled={!password || isOverLimit || isSharing}
            variant="outline"
            className="flex-1"
          >
            <Share2 className="h-4 w-4 mr-2" />
            {isSharing ? "Creating Link..." : "Create Share Link"}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
