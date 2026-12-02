const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g
const NUL = String.fromCharCode(0)
const BYTE_ORDER_MARK = String.fromCharCode(0xfeff)
const REPLACEMENT_CHAR = String.fromCharCode(0xfffd)
const SPECIAL_CODES = new Set([0x7f, 0x85, 0x2028, 0x2029])
const PLAIN_SCALAR = /^\p{L}[\p{L}\p{N} ,.()/_+-]*$/u
const RESERVED_WORD = /^(?:true|false|null|yes|no|on|off|y|n)$/i

export function cleanText(text: string): string {
  const withoutBom = text.startsWith(BYTE_ORDER_MARK) ? text.slice(1) : text
  return withoutBom
    .replace(/\r\n?/g, '\n')
    .replaceAll(NUL, '')
    .replace(LONE_SURROGATE, REPLACEMENT_CHAR)
}

export function cleanLine(text: string): string {
  return cleanText(text)
    .replace(/\s*\n\s*/g, ' ')
    .trim()
}

function trimTrailingNewlines(text: string): string {
  let end = text.length
  while (end > 0 && text[end - 1] === '\n') end -= 1
  return text.slice(0, end)
}

export function withFinalNewline(text: string): string {
  const cleaned = trimTrailingNewlines(cleanText(text))
  return cleaned.trim().length === 0 ? '' : `${cleaned}\n`
}

export function joinBlocks(...blocks: readonly string[]): string {
  const parts = blocks
    .map((block) => trimTrailingNewlines(cleanText(block)))
    .filter((block) => block.trim().length > 0)
  return parts.length === 0 ? '' : `${parts.join('\n\n')}\n`
}

export function inlineMarkdown(text: string): string {
  return cleanLine(text).replace(/[\\`*_[\]<>|]/g, '\\$&')
}

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length
}

function escapeChar(char: string): string {
  const code = char.codePointAt(0) ?? 0
  return SPECIAL_CODES.has(code) ? `\\u${code.toString(16).padStart(4, '0')}` : char
}

function yamlScalar(value: string): string {
  const line = cleanLine(value)
  const plain =
    line === value && PLAIN_SCALAR.test(line) && !line.endsWith(' ') && !RESERVED_WORD.test(line)
  return plain ? line : Array.from(JSON.stringify(cleanText(value)), escapeChar).join('')
}

export function yamlFrontmatter(
  entries: readonly (readonly [string, string])[],
  body: string,
): string {
  const header = `---\n${entries.map(([key, value]) => `${key}: ${yamlScalar(value)}`).join('\n')}\n---\n`
  return body.length === 0 ? header : `${header}\n${body}`
}
