import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ASSETS, MANIFEST_JSON } from '../src/generated/assets'
import { RUNTIME_VERSION } from '../src/contract'

const assetsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets')

function walk(dir: string, prefix = ''): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    return entry.isDirectory() ? walk(path.join(dir, entry.name), relative) : [relative]
  })
}

describe('embed', () => {
  it('src/generated/assets.ts é igual a assets/** (rode npm run embed -w @agentis/runtime)', () => {
    const names = walk(assetsDir).sort()
    expect(Object.keys(ASSETS).sort()).toEqual(names)
    for (const name of names) {
      expect(ASSETS[name], name).toBe(fs.readFileSync(path.join(assetsDir, name), 'utf8'))
    }
  })

  it('o manifesto tem o sha256 correto de cada arquivo', () => {
    const manifest = JSON.parse(MANIFEST_JSON) as {
      runtime: string
      arquivos: Record<string, string>
    }
    expect(manifest.runtime).toBe(RUNTIME_VERSION)
    expect(Object.keys(manifest.arquivos).sort()).toEqual(Object.keys(ASSETS).sort())
    for (const [name, hash] of Object.entries(manifest.arquivos)) {
      const digest = createHash('sha256')
        .update(fs.readFileSync(path.join(assetsDir, name)))
        .digest('hex')
      expect(hash, name).toBe(`sha256:${digest}`)
    }
  })

  it('traz os 34 módulos de lib e a entrada fina', () => {
    const libs = Object.keys(ASSETS).filter((name) => name.startsWith('lib/'))
    expect(libs).toHaveLength(34)
    expect(ASSETS['bin/agentis.mjs']).toContain("import('../lib/cli.mjs')")
  })
})
