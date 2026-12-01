import { describe, expect, it } from 'vitest'
import { ASSETS } from '../src/generated/assets'

const FORBIDDEN = [
  'import.meta.dirname',
  'import.meta.filename',
  'fs.globSync',
  'process.getBuiltinModule',
  'Array.fromAsync',
  'Promise.withResolvers',
  'Object.groupBy',
  'require(',
]

describe('compatibilidade com Node 18', () => {
  it('não usa APIs novas', () => {
    for (const [name, content] of Object.entries(ASSETS)) {
      for (const api of FORBIDDEN) expect(content, `${name} usa ${api}`).not.toContain(api)
    }
  })

  it('importa só node:* e módulos relativos', () => {
    const pattern = /(?:from\s+|import\()\s*['"]([^'"]+)['"]/g
    for (const [name, content] of Object.entries(ASSETS)) {
      for (const match of content.matchAll(pattern)) {
        const specifier = match[1] as string
        expect(
          specifier.startsWith('node:') ||
            specifier.startsWith('./') ||
            specifier.startsWith('../'),
          `${name}: ${specifier}`,
        ).toBe(true)
      }
    }
  })

  it('não usa exec, execSync nem shell: true', () => {
    for (const [name, content] of Object.entries(ASSETS)) {
      expect(content, name).not.toMatch(/(?<![.\w])exec(Sync|FileSync)?\(/)
      expect(content, name).not.toMatch(/shell:\s*true/)
    }
  })
})
