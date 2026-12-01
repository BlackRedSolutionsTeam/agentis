import { toolConfigFiles, GITIGNORE_CONTENT } from './configs'
import type { RuntimeFile, RuntimeFileOptions } from './contract'
import { ASSETS, MANIFEST_JSON } from './generated/assets'

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1
  return a > b ? 1 : 0
}

export function runtimeFiles(options: RuntimeFileOptions): RuntimeFile[] {
  const files: RuntimeFile[] = Object.entries(ASSETS).map(([name, content]) => ({
    path: `.agentis/${name}`,
    content,
  }))
  files.push({ path: '.agentis/manifesto.json', content: MANIFEST_JSON })
  files.push({ path: '.agentis/.gitignore', content: GITIGNORE_CONTENT })
  const tools = [...new Set(options.tools)]
  for (const tool of tools) files.push(...toolConfigFiles(tool, options))
  return files.sort((a, b) => compareCodeUnits(a.path, b.path))
}
