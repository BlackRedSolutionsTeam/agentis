import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from 'smol-toml'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSandbox, type Sandbox } from './helpers/sandbox'

interface InstallModule {
  applyInstall: (
    root: string,
    tool: string,
    options?: { simular?: boolean; desinstalar?: boolean; log?: (line: string) => void },
  ) => number
  mergeJsonConfig: (
    existing: Record<string, unknown>,
    template: Record<string, unknown>,
  ) => Record<string, unknown>
  removeJsonConfig: (
    existing: Record<string, unknown>,
    template: Record<string, unknown>,
  ) => Record<string, unknown>
  mergeTomlBlock: (text: string, block: string) => string
  removeTomlBlock: (text: string) => string
}

let box: Sandbox
let lib: InstallModule

beforeEach(async () => {
  box = createSandbox()
  lib = (await import(
    pathToFileURL(box.path('.agentis', 'lib', 'install.mjs')).href
  )) as InstallModule
})
afterEach(() => box.cleanup())

const USER_SETTINGS = {
  permissions: { allow: ['Bash(ls)'], deny: ['Read(.env)'] },
  hooks: {
    PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'echo meu-gancho' }] }],
  },
  env: { FOO: '1' },
  mcpServersLixo: true,
}

function json(file: string): Record<string, unknown> {
  return JSON.parse(box.read(file)) as Record<string, unknown>
}

function agentisCommands(value: unknown): number {
  return (JSON.stringify(value).match(/\.agentis\/bin\/agentis\.mjs/g) ?? []).length
}

describe('instalar', () => {
  it('é idempotente, preserva o que é do usuário e desinstalar volta ao original', () => {
    box.write('.claude/settings.local.json', `${JSON.stringify(USER_SETTINGS, null, 2)}\n`)
    box.write(
      '.mcp.json',
      `${JSON.stringify({ mcpServers: { outro: { command: 'x' } } }, null, 2)}\n`,
    )
    const originalSettings = box.read('.claude/settings.local.json')
    const originalMcp = box.read('.mcp.json')
    expect(lib.applyInstall(box.dir, 'claude')).toBe(2)
    const once = box.read('.claude/settings.local.json')
    expect(lib.applyInstall(box.dir, 'claude')).toBe(0)
    expect(box.read('.claude/settings.local.json')).toBe(once)
    const settings = json('.claude/settings.local.json') as {
      permissions: { allow: string[]; deny: string[] }
      hooks: Record<string, unknown[]>
      env: Record<string, string>
    }
    expect(settings.permissions.allow).toContain('Bash(ls)')
    expect(settings.permissions.deny).toContain('Read(.env)')
    expect(settings.permissions.deny).toContain('Edit(.agentis/bin/**)')
    expect(
      settings.permissions.allow.filter((p) => p === 'mcp__agentis-bus__bus_post'),
    ).toHaveLength(1)
    expect(settings.env).toMatchObject({ FOO: '1', CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH: '1' })
    expect(settings.hooks.PreToolUse).toHaveLength(2)
    expect(JSON.stringify(settings.hooks.PreToolUse)).toContain('echo meu-gancho')
    expect(agentisCommands(settings.hooks)).toBe(8)
    expect(Object.keys((json('.mcp.json') as { mcpServers: object }).mcpServers).sort()).toEqual([
      'agentis-bus',
      'outro',
    ])
    const backups = fs.readdirSync(box.path('.agentis', 'backup'))
    expect(backups).toHaveLength(1)
    expect(
      fs.readFileSync(
        box.path('.agentis', 'backup', backups[0] as string, '.claude', 'settings.local.json'),
        'utf8',
      ),
    ).toBe(originalSettings)
    expect(lib.applyInstall(box.dir, 'claude', { desinstalar: true })).toBe(2)
    expect(box.read('.claude/settings.local.json')).toBe(
      originalSettings.replace('"mcpServersLixo": true', '"mcpServersLixo": true'),
    )
    expect(JSON.parse(box.read('.claude/settings.local.json'))).toEqual(
      JSON.parse(originalSettings),
    )
    expect(JSON.parse(box.read('.mcp.json'))).toEqual(JSON.parse(originalMcp))
  })

  it('arquivo criado pelo instalar vai para .git/info/exclude e some ao desinstalar', () => {
    expect(lib.applyInstall(box.dir, 'claude')).toBe(2)
    expect(fs.readFileSync(box.path('.git', 'info', 'exclude'), 'utf8')).toContain('.mcp.json')
    expect(fs.readFileSync(box.path('.git', 'info', 'exclude'), 'utf8')).toContain(
      '.claude/settings.local.json',
    )
    expect(box.git('status', '--porcelain', '--', '.mcp.json')).toBe('')
    expect(lib.applyInstall(box.dir, 'claude', { desinstalar: true })).toBe(2)
    expect(fs.existsSync(box.path('.mcp.json'))).toBe(false)
    expect(fs.existsSync(box.path('.claude', 'settings.local.json'))).toBe(false)
    expect(fs.readFileSync(box.path('.git', 'info', 'exclude'), 'utf8')).not.toContain('.mcp.json')
  })

  it('--simular não grava nada', () => {
    const lines: string[] = []
    expect(
      lib.applyInstall(box.dir, 'claude', { simular: true, log: (line) => lines.push(line) }),
    ).toBe(2)
    expect(fs.existsSync(box.path('.mcp.json'))).toBe(false)
    expect(fs.existsSync(box.path('.agentis', 'backup'))).toBe(false)
    expect(lines.join('\n')).toContain('simulação')
  })

  it('Codex: bloco TOML marcado, idempotente, e tabela em conflito recusa com 2', () => {
    const user = '[model]\nname = "x"\n'
    box.write('.codex/config.toml', user)
    expect(lib.applyInstall(box.dir, 'codex')).toBe(2)
    const text = box.read('.codex/config.toml')
    expect(text).toContain('# agentis:begin')
    expect(text).toContain('# agentis:end')
    const toml = parse(text) as { model: { name: string }; mcp_servers: Record<string, unknown> }
    expect(toml.model.name).toBe('x')
    expect(toml.mcp_servers['agentis-bus']).toBeDefined()
    expect(lib.applyInstall(box.dir, 'codex')).toBe(0)
    expect(box.read('.codex/config.toml')).toBe(text)
    expect(agentisCommands(json('.codex/hooks.json'))).toBe(6)
    lib.applyInstall(box.dir, 'codex', { desinstalar: true })
    expect(box.read('.codex/config.toml')).toBe(user)
    box.write('.codex/config.toml', '[mcp_servers.agentis-bus]\ncommand = "outro"\n')
    expect(() => lib.applyInstall(box.dir, 'codex')).toThrowError(/fora dos marcadores/)
    try {
      lib.applyInstall(box.dir, 'codex')
    } catch (error) {
      expect((error as { code: number }).code).toBe(2)
    }
  })

  it('servidor MCP existente com outro conteúdo dá 2', () => {
    box.write('.mcp.json', JSON.stringify({ mcpServers: { 'agentis-bus': { command: 'outro' } } }))
    try {
      lib.applyInstall(box.dir, 'claude')
      expect.unreachable()
    } catch (error) {
      expect((error as { code: number }).code).toBe(2)
    }
    box.write('.mcp.json', '{nao json')
    expect(() => lib.applyInstall(box.dir, 'claude')).toThrowError(/JSON válido/)
  })

  it('Cursor e Gemini mesclam e voltam ao original', () => {
    box.write(
      '.gemini/settings.json',
      JSON.stringify({ theme: 'x', mcpServers: { a: { command: 'a' } } }),
    )
    box.write(
      '.cursor/hooks.json',
      JSON.stringify({ version: 1, hooks: { stop: [{ command: 'meu' }] } }),
    )
    lib.applyInstall(box.dir, 'gemini')
    lib.applyInstall(box.dir, 'cursor')
    expect(lib.applyInstall(box.dir, 'gemini')).toBe(0)
    expect(lib.applyInstall(box.dir, 'cursor')).toBe(0)
    expect(agentisCommands(json('.gemini/settings.json'))).toBeGreaterThan(5)
    expect((json('.cursor/hooks.json').hooks as { stop: unknown[] }).stop).toHaveLength(2)
    lib.applyInstall(box.dir, 'gemini', { desinstalar: true })
    lib.applyInstall(box.dir, 'cursor', { desinstalar: true })
    expect(json('.gemini/settings.json')).toEqual({
      theme: 'x',
      mcpServers: { a: { command: 'a' } },
    })
    expect(json('.cursor/hooks.json')).toEqual({
      version: 1,
      hooks: { stop: [{ command: 'meu' }] },
    })
  })

  it('funções puras de mescla e remoção', () => {
    expect(lib.mergeTomlBlock('', '# agentis:begin\nx\n# agentis:end\n')).toBe(
      '# agentis:begin\nx\n# agentis:end\n',
    )
    expect(lib.removeTomlBlock('a = 1\n\n# agentis:begin\nx\n# agentis:end\n')).toBe('a = 1\n')
    expect(
      lib.removeJsonConfig({ permissions: { allow: ['mcp__agentis-bus__bus_post'] } }, {}),
    ).toEqual({})
  })

  it('por processo, só as recusas: sem TTY e dentro de agente dão 2', () => {
    expect(box.run(['instalar']).code).toBe(2)
    expect(box.run(['desinstalar', '--simular']).code).toBe(2)
    expect(box.run(['instalar'], { env: { CLAUDECODE: '1' } }).code).toBe(2)
    expect(box.run(['instalar'], { env: { AGENTIS_SESSION: 's-aaaaaaaaaaaaaaaa' } }).code).toBe(2)
    expect(box.run(['instalar'], { env: { CODEX_SANDBOX: 'seatbelt' } }).code).toBe(2)
    expect(fs.existsSync(path.join(box.dir, '.mcp.json'))).toBe(false)
  })
})
