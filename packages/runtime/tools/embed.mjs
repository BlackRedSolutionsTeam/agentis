import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const packageDir = path.resolve(here, '..')
const assetsDir = path.join(packageDir, 'assets')
const output = path.join(packageDir, 'src', 'generated', 'assets.ts')

function walk(dir, prefix = '') {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    if (entry.isDirectory()) out.push(...walk(path.join(dir, entry.name), relative))
    else out.push(relative)
  }
  return out
}

const contract = fs.readFileSync(path.join(packageDir, 'src', 'contract.ts'), 'utf8')
const version = /RUNTIME_VERSION = '([^']+)'/.exec(contract)[1]
const names = walk(assetsDir).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
const assets = {}
const hashes = {}
for (const name of names) {
  const content = fs.readFileSync(path.join(assetsDir, name), 'utf8')
  assets[name] = content
  hashes[name] = `sha256:${createHash('sha256').update(content).digest('hex')}`
}
const manifest = `${JSON.stringify({ runtime: version, arquivos: hashes }, null, 2)}\n`
const body = [
  'export const ASSETS: Record<string, string> = ',
  JSON.stringify(assets, null, 2),
  '\n\nexport const MANIFEST_JSON: string = ',
  JSON.stringify(manifest),
  '\n',
].join('')
fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(output, body)
process.stdout.write(`${names.length} arquivos embutidos em src/generated/assets.ts\n`)
