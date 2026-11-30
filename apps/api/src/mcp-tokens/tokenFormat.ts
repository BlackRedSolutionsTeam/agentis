import { randomBytes } from 'node:crypto'
import { sha256Hex } from '../security/hash'

export const TOKEN_PREFIX = 'agt_'
const TOKEN_PATTERN = /^agt_[A-Za-z0-9_-]{43}$/
const DISPLAY_PREFIX_LENGTH = 8

export interface GeneratedToken {
  token: string
  hash: string
  prefix: string
}

export function generateToken(): GeneratedToken {
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`
  return { token, hash: hashToken(token), prefix: token.slice(0, DISPLAY_PREFIX_LENGTH) }
}

export function hashToken(token: string): string {
  return sha256Hex(token)
}

export function looksLikeToken(value: string): boolean {
  return TOKEN_PATTERN.test(value)
}

export function readBearer(header: string | undefined): string | null {
  if (header === undefined) return null
  const [scheme, value, ...rest] = header.trim().split(/\s+/)
  if (scheme?.toLowerCase() !== 'bearer' || value === undefined || rest.length > 0) return null
  return looksLikeToken(value) ? value : null
}
