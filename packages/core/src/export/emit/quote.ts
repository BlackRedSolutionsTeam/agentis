import { cleanText } from './text'

const SPECIAL_CODES = new Set([0x7f, 0x85, 0x2028, 0x2029])

function escapeChar(char: string): string {
  const code = char.codePointAt(0) ?? 0
  return SPECIAL_CODES.has(code) ? `\\u${code.toString(16).padStart(4, '0')}` : char
}

export function quoteString(value: string): string {
  return Array.from(JSON.stringify(cleanText(value)), escapeChar).join('')
}
