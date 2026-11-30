const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g
const NUL = String.fromCharCode(0)
const BYTE_ORDER_MARK = String.fromCharCode(0xfeff)
const REPLACEMENT_CHAR = String.fromCharCode(0xfffd)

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

export function trimTrailingNewlines(text: string): string {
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

export function lineCount(text: string): number {
  return text.length === 0 ? 0 : trimTrailingNewlines(text).split('\n').length
}

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length
}

export function neutralizeMarkers(text: string): string {
  return text.replace(/<!--(\s*)agentis:/gi, '<!--$1agentis :')
}
