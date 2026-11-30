import { quoteString } from './quote'
import { cleanLine } from './text'

const PLAIN_SCALAR = /^\p{L}[\p{L}\p{N} ,.()/_+-]*$/u
const RESERVED_WORD = /^(?:true|false|null|yes|no|on|off|y|n)$/i

export type YamlValue = string | readonly string[]
export type YamlEntry = readonly [key: string, value: YamlValue]

export function yamlScalar(value: string): string {
  const line = cleanLine(value)
  const plain =
    line === value && PLAIN_SCALAR.test(line) && !line.endsWith(' ') && !RESERVED_WORD.test(line)
  return plain ? line : quoteString(value)
}

function entryLines([key, value]: YamlEntry): string[] {
  if (typeof value === 'string') return [`${key}: ${yamlScalar(value)}`]
  return [`${key}:`, ...value.map((item) => `  - ${yamlScalar(item)}`)]
}

export function yamlFrontmatter(entries: readonly YamlEntry[], body: string): string {
  const lines = entries
    .filter(([, value]) => typeof value === 'string' || value.length > 0)
    .flatMap(entryLines)
  const header = `---\n${lines.join('\n')}\n---\n`
  return body.length === 0 ? header : `${header}\n${body}`
}
