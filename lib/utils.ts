import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatTimeRemaining(seconds: number): string {
  if (seconds <= 0) return 'Expired';

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${remainingSeconds}s`;
  return `${remainingSeconds}s`;
}

/**
 * Copy text to the clipboard. When `clearAfterMs` is set (used for plaintext
 * secrets), best-effort clear the live clipboard afterwards to shrink the
 * window during which the secret sits in the OS / cloud-synced clipboard.
 * The clear only overwrites if the clipboard still holds our value, and any
 * permission error is swallowed — it cannot remove entries already captured
 * by OS clipboard history (Win+V), so callers must not rely on it.
 */
export async function copyToClipboard(text: string, clearAfterMs?: number): Promise<boolean> {
  if (!navigator.clipboard || !window.isSecureContext) return false;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return false;
  }
  if (clearAfterMs && clearAfterMs > 0) {
    scheduleClipboardClear(text, clearAfterMs);
  }
  return true;
}

function scheduleClipboardClear(value: string, delayMs: number): void {
  setTimeout(async () => {
    try {
      const current = await navigator.clipboard.readText();
      if (current === value) {
        await navigator.clipboard.writeText('');
      }
    } catch {
      // Reading the clipboard may be denied without a user gesture — that's fine,
      // we simply skip clearing rather than wiping unrelated clipboard content.
    }
  }, delayMs);
}
