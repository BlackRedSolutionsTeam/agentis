import type { McpToken } from '@/shared/api/contract'

export type ExpiryTone = 'ok' | 'soon' | 'expired'

export interface ExpiryInfo {
  tone: ExpiryTone
  label: string
}

const DAY_MS = 24 * 60 * 60 * 1000
const SOON_DAYS = 7
const RECENT_USE_MS = 5 * 60 * 1000

export function expiryInfo(expiresAt: string, now: number): ExpiryInfo {
  const remaining = Date.parse(expiresAt) - now
  if (Number.isNaN(remaining) || remaining <= 0) return { tone: 'expired', label: 'Expirado' }
  const days = Math.ceil(remaining / DAY_MS)
  const label = days <= 1 ? 'Expira hoje' : `Expira em ${days} dias`
  return { tone: days < SOON_DAYS ? 'soon' : 'ok', label }
}

export function lastUsedInfo(
  token: Pick<McpToken, 'lastUsedAt'>,
  now: number,
): { label: string; recent: boolean } {
  if (token.lastUsedAt === null) return { label: 'Nunca usado', recent: false }
  const elapsed = Math.max(0, now - Date.parse(token.lastUsedAt))
  const minutes = Math.round(elapsed / 60_000)
  const label =
    minutes < 1
      ? 'Agora há pouco'
      : minutes < 60
        ? `Há ${minutes} min`
        : minutes < 60 * 24
          ? `Há ${Math.round(minutes / 60)} h`
          : `Há ${Math.round(minutes / 60 / 24)} dias`
  return { label, recent: elapsed < RECENT_USE_MS }
}

export function maskedPrefix(prefix: string): string {
  return `${prefix}…`
}

export function validityLabel(days: number): string {
  return days === 365 ? '1 ano' : `${days} dias`
}
