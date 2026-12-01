import { parse } from 'smol-toml'
import { describe, expect, it } from 'vitest'
import { runtimeFiles } from '../src'
import {
  BOARD_TOOL_NAMES,
  DISPATCH_TOOL_NAMES,
  SESSION_TOOL_NAMES,
  RUNTIME_TOOLS,
  type RuntimeFileOptions,
} from '../src/contract'

const FORBIDDEN = [
  '--dangerously-skip-permissions',
  'bypassPermissions',
  '--permission-mode auto',
  '--dangerously-bypass-approvals-and-sandbox',
  '--yolo',
  'danger-full-access',
  '--dangerously-bypass-hook-trust',
  '--approval-mode yolo',
  '--skip-trust',
  'GEMINI_CLI_TRUST_WORKSPACE',
  '--force',
  'enableAllProjectMcpServers',
  'disableAllHooks',
  '--bare',
]

function paths(options: RuntimeFileOptions): string[] {
  return runtimeFiles(options).map((file) => file.path)
}

function fileOf(options: RuntimeFileOptions, name: string): string {
  const found = runtimeFiles(options).find((file) => file.path === name)
  if (!found) throw new Error(`faltou ${name}`)
  return found.content
}

const all = { board: true, sessions: true, tools: RUNTIME_TOOLS }

describe('runtimeFiles', () => {
  it('lista o runtime fixo e só as configs das ferramentas pedidas', () => {
    const list = paths({ board: true, sessions: true, tools: ['claude'] })
    expect(list).toContain('.agentis/bin/agentis.mjs')
    expect(list).toContain('.agentis/manifesto.json')
    expect(list).toContain('.agentis/.gitignore')
    expect(list.filter((p) => p.startsWith('.agentis/lib/'))).toHaveLength(34)
    expect(list).toContain('.agentis/config/claude/settings.json')
    expect(list).toContain('.agentis/config/claude/mcp.json')
    expect(list.some((p) => p.includes('/config/codex/'))).toBe(false)
    expect(list.every((p) => p.startsWith('.agentis/'))).toBe(true)
  })

  it('traz hooks.json só com o quadro', () => {
    expect(paths(all)).toContain('.agentis/config/codex/hooks.json')
    expect(paths(all)).toContain('.agentis/config/cursor/hooks.json')
    const off = paths({ ...all, board: false })
    expect(off).not.toContain('.agentis/config/codex/hooks.json')
    expect(off).not.toContain('.agentis/config/cursor/hooks.json')
  })

  it('é determinística e ordenada por unidade de código', () => {
    const first = runtimeFiles(all)
    expect(runtimeFiles(all)).toEqual(first)
    const names = first.map((f) => f.path)
    expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)))
    expect(runtimeFiles({ ...all, tools: ['gemini', 'claude', 'cursor', 'codex'] })).toEqual(first)
  })

  it('gera JSON e TOML válidos, com LF e quebra final', () => {
    for (const file of runtimeFiles(all)) {
      expect(file.content.includes('\r'), file.path).toBe(false)
      expect(file.content.endsWith('\n'), file.path).toBe(true)
      if (file.path.endsWith('.json'))
        expect(() => void JSON.parse(file.content), file.path).not.toThrow()
      if (file.path.endsWith('.toml')) {
        const toml = parse(file.content) as { mcp_servers: Record<string, unknown> }
        expect(toml.mcp_servers['agentis-bus']).toBeDefined()
      }
    }
  })

  it('sem quadro não há ganchos nem ferramentas do quadro', () => {
    const settings = JSON.parse(
      fileOf({ ...all, board: false }, '.agentis/config/claude/settings.json'),
    ) as {
      hooks?: unknown
      permissions: { allow: string[] }
    }
    expect(settings.hooks).toBeUndefined()
    const allow = settings.permissions.allow.join('\n')
    for (const name of BOARD_TOOL_NAMES) expect(allow).not.toContain(name)
    for (const name of DISPATCH_TOOL_NAMES) expect(allow).toContain(name)
    const gemini = JSON.parse(
      fileOf({ ...all, board: false }, '.agentis/config/gemini/settings.json'),
    ) as {
      hooks?: unknown
      mcpServers: { 'agentis-bus': { includeTools: string[] } }
    }
    expect(gemini.hooks).toBeUndefined()
    expect(gemini.mcpServers['agentis-bus'].includeTools).toEqual([
      ...DISPATCH_TOOL_NAMES,
      ...SESSION_TOOL_NAMES,
    ])
  })

  it('modo A não libera delegar*; modo B libera', () => {
    const modeA = fileOf({ ...all, sessions: false }, '.agentis/config/claude/settings.json')
    const modeB = fileOf(all, '.agentis/config/claude/settings.json')
    expect(modeA).not.toContain('delegar*')
    expect(modeB).toContain('delegar*')
  })

  it('mantém o deny das áreas do runtime e dos comandos de instalação', () => {
    const settings = JSON.parse(fileOf(all, '.agentis/config/claude/settings.json')) as {
      permissions: { deny: string[] }
    }
    const deny = settings.permissions.deny
    expect(deny).toContain('Edit(.agentis/bin/**)')
    expect(deny).toContain('Write(.agentis/lib/**)')
    expect(deny).toContain('Edit(.agentis/agentis.json)')
    expect(deny).toContain('Bash(node .agentis/bin/agentis.mjs instalar*)')
    expect(deny).not.toContain('Edit(.agentis/tarefas/**)')
  })

  it('nenhum arquivo contém flag da lista "nunca"', () => {
    for (const file of runtimeFiles(all)) {
      for (const flag of FORBIDDEN)
        expect(file.content, `${file.path}: ${flag}`).not.toContain(flag)
    }
  })

  it('os ganchos usam o comando de cada ferramenta', () => {
    const claude = fileOf(all, '.agentis/config/claude/settings.json')
    expect(claude).toContain('guard claude pre-edit')
    expect(fileOf(all, '.agentis/config/codex/hooks.json')).toContain(
      'git rev-parse --show-toplevel',
    )
    expect(fileOf(all, '.agentis/config/cursor/hooks.json')).toContain('"failClosed": true')
    expect(fileOf(all, '.agentis/config/gemini/settings.json')).toContain('$GEMINI_PROJECT_DIR')
  })
})
