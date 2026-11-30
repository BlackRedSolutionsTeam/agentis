import { quoteString } from './quote'
import { cleanText } from './text'

function escapeControl(char: string): string {
  return `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`
}

export function tomlString(value: string): string {
  return quoteString(value)
}

export function tomlMultiline(value: string): string {
  const escaped = cleanText(value)
    .replace(/\\/g, '\\\\')
    .replace(/[^\n\t -~\u0080-\uffff]/g, escapeControl)
    .replace(/"{3,}/g, (run) => '\\"'.repeat(run.length))
  const body = escaped.endsWith('\n') ? escaped : `${escaped}\n`
  return `"""\n${body}"""`
}

export type TomlEntry = readonly [key: string, renderedValue: string]

export function tomlDocument(entries: readonly TomlEntry[]): string {
  return `${entries.map(([key, value]) => `${key} = ${value}`).join('\n')}\n`
}
