import fs from 'node:fs'
import os from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  claudeEdit,
  claudeTool,
  codexPatch,
  codexRawPatch,
  cursorEdit,
  cursorShell,
  geminiReplace,
  geminiWrite,
} from './helpers/hookInputs'
import { SESSION_A, SESSION_B, createSandbox, type Sandbox } from './helpers/sandbox'

let box: Sandbox

beforeEach(() => {
  box = createSandbox()
})
afterEach(() => box.cleanup())

const A = () => box.as(SESSION_A, { AGENTIS_AGENT: 'orquestrador' })
const B = () => box.as(SESSION_B, { AGENTIS_AGENT: 'revisor' })

function hook(
  tool: string,
  event: string,
  payload: unknown,
  env: Record<string, string | undefined> = A(),
) {
  return box.run(['guard', tool, event], {
    env,
    input: typeof payload === 'string' ? payload : JSON.stringify(payload),
  })
}

describe('guarda', () => {
  it('arquivo livre: 0 e reserva automática', () => {
    expect(hook('claude', 'pre-edit', claudeEdit('src/a.ts')).code).toBe(0)
    const reservas = box.statusBody().reservas as {
      caminho: string
      sessao: string
    }[]
    expect(reservas).toEqual([expect.objectContaining({ caminho: 'src/a.ts', sessao: SESSION_A })])
  })

  it.each([
    ['claude Edit', 'claude', claudeEdit('src/a.ts')],
    ['claude Write', 'claude', claudeTool('Write', { file_path: 'src/a.ts' })],
    ['claude MultiEdit', 'claude', claudeTool('MultiEdit', { file_path: 'src/a.ts' })],
    ['claude NotebookEdit', 'claude', claudeTool('NotebookEdit', { notebook_path: 'src/a.ts' })],
    ['codex patch', 'codex', codexPatch('src/a.ts')],
    ['codex Add', 'codex', codexRawPatch(['*** Add File: src/a.ts', '+x'])],
    ['codex Delete', 'codex', codexRawPatch(['*** Delete File: src/a.ts'])],
    ['codex Move', 'codex', codexRawPatch(['*** Update File: src/x.ts', '*** Move to: src/a.ts'])],
    ['gemini write_file', 'gemini', geminiWrite('src/a.ts')],
    ['gemini replace', 'gemini', geminiReplace('src/a.ts')],
    ['cursor', 'cursor', cursorEdit('src/a.ts')],
  ])('reservado por outra sessão: %s dá 2 com o nome do dono', (_name, tool, payload) => {
    expect(box.run(['claim', 'src/a.ts'], { env: B() }).code).toBe(0)
    const result = hook(tool, 'pre-edit', payload)
    expect(result.code).toBe(2)
    expect(result.stderr + result.stdout).toContain('revisor')
  })

  it('codex: cabeçalho malicioso é recusado', () => {
    const result = hook('codex', 'pre-edit', codexPatch('../../x'))
    expect(result.code).toBe(2)
  })

  it('cursor: formato JSON de saída, com e sem caminho', () => {
    box.run(['claim', 'src/a.ts'], { env: B() })
    const denied = hook('cursor', 'pre-edit', cursorEdit('src/a.ts'))
    expect(denied.code).toBe(2)
    expect(JSON.parse(denied.stdout)).toMatchObject({ permission: 'deny' })
    const free = hook('cursor', 'pre-edit', cursorEdit('src/b.ts'))
    expect(JSON.parse(free.stdout)).toEqual({ permission: 'allow' })
    expect(JSON.parse(hook('cursor', 'pre-edit', cursorEdit(null)).stdout)).toEqual({
      permission: 'allow',
    })
    expect(JSON.parse(hook('cursor', 'pre-edit', cursorShell()).stdout)).toEqual({
      permission: 'allow',
    })
  })

  it('mudou desde a leitura por outra sessão: 2 com o autor', () => {
    hook('claude', 'post-read', claudeTool('Read', { file_path: 'src/a.ts' }))
    box.run(['claim', 'src/b.ts'], { env: A() })
    expect(box.run(['claim', 'src/a.ts'], { env: B() }).code).toBe(0)
    box.write('src/a.ts', 'export const a = 7\n')
    hook('claude', 'post-edit', claudeEdit('src/a.ts'), B())
    box.run(['release'], { env: B() })
    const result = hook('claude', 'pre-edit', claudeEdit('src/a.ts'))
    expect(result.code).toBe(2)
    expect(result.stderr).toContain('revisor')
    expect(result.stderr).toContain('mudou desde a sua leitura')
  })

  it('editor externo: 2 com "fora do Agentis"', () => {
    hook('claude', 'pre-edit', claudeEdit('src/a.ts'))
    box.write('src/a.ts', 'export const a = 8\n')
    const result = hook('claude', 'pre-edit', claudeEdit('src/a.ts'))
    expect(result.code).toBe(2)
    expect(result.stderr).toContain('fora do Agentis')
  })

  it('mudou durante a sessão sem base: 2', () => {
    box.run(['baseline'], { env: A() })
    box.write('src/a.ts', 'export const a = 9\n')
    const result = hook('claude', 'pre-edit', claudeEdit('src/a.ts'))
    expect(result.code).toBe(2)
  })

  it('própria edição: 0, e post-edit atualiza a base', () => {
    expect(hook('claude', 'pre-edit', claudeEdit('src/a.ts')).code).toBe(0)
    box.write('src/a.ts', 'export const a = 10\n')
    expect(hook('claude', 'post-edit', claudeEdit('src/a.ts')).code).toBe(0)
    expect(hook('claude', 'pre-edit', claudeEdit('src/a.ts')).code).toBe(0)
    const altered = box.eventsOf('alterou')
    expect(altered).toHaveLength(1)
    expect(altered[0]).toMatchObject({ origem: 'gancho', ferramenta: 'claude' })
  })

  it('.agentis/lib/x.mjs: 2', () => {
    expect(hook('claude', 'pre-edit', claudeEdit('.agentis/lib/x.mjs')).code).toBe(2)
  })

  it('fora da raiz: 0', () => {
    expect(hook('claude', 'pre-edit', claudeEdit('/tmp/qualquer-coisa.txt')).code).toBe(0)
  })

  it('stdin malformado ou maior que 1 MiB bloqueia no pre-edit e é 0 nos outros', () => {
    expect(hook('claude', 'pre-edit', '{nao-json').code).toBe(2)
    expect(hook('claude', 'pre-edit', 'x'.repeat(1024 * 1024 + 10)).code).toBe(2)
    expect(hook('claude', 'post-edit', '{nao-json').code).toBe(0)
    const logs = fs
      .readdirSync(box.path('.agentis', 'logs'))
      .filter((n) => n.startsWith('ganchos-'))
    expect(logs.length).toBe(1)
  })

  it('lock preso com dono vivo bloqueia citando doctor', () => {
    fs.mkdirSync(box.path('.agentis', 'bus', 'lock.d'), { recursive: true })
    fs.writeFileSync(
      box.path('.agentis', 'bus', 'lock.d', 'owner.json'),
      JSON.stringify({
        pid: process.pid,
        host: os.hostname(),
        nonce: 'n',
        expira: new Date(Date.now() + 60000).toISOString(),
      }),
    )
    const result = hook(
      'claude',
      'pre-edit',
      claudeEdit('src/a.ts'),
      A() && { ...A(), AGENTIS_LOCK_WAIT_MS: '300' },
    )
    expect(result.code).toBe(2)
    expect(result.stderr).toContain('doctor')
  })

  it('AGENTIS_GUARD=off não tem efeito', () => {
    box.run(['claim', 'src/a.ts'], { env: B() })
    const result = hook('claude', 'pre-edit', claudeEdit('src/a.ts'), {
      ...A(),
      AGENTIS_GUARD: 'off',
    })
    expect(result.code).toBe(2)
  })

  it('quadro desligado não bloqueia', () => {
    const off = createSandbox({ quadro: false })
    try {
      const result = off.run(['guard', 'claude', 'pre-edit'], {
        env: off.as(SESSION_A),
        input: JSON.stringify(claudeEdit('src/a.ts')),
      })
      expect(result.code).toBe(0)
    } finally {
      off.cleanup()
    }
  })

  it('session-start devolve contexto e subagent-stop libera as reservas do sub-agente', () => {
    box.run(['claim', 'src/b.ts'], { env: B() })
    const start = hook('claude', 'session-start', { session_id: 's1' })
    const out = JSON.parse(start.stdout) as { hookSpecificOutput: { additionalContext: string } }
    expect(out.hookSpecificOutput.additionalContext).toContain('src/b.ts')
    expect(out.hookSpecificOutput.additionalContext).toContain('não ordem')
    expect(out.hookSpecificOutput.additionalContext.length).toBeLessThanOrEqual(4000)
    expect(hook('cursor', 'session-start', { conversation_id: 'c' }).stdout.trim()).toBe('{}')
    hook('claude', 'pre-edit', { ...claudeEdit('src/a.ts'), agent_type: 'leitor' })
    expect(box.statusBody().reservas.map((r: { caminho: string }) => r.caminho)).toContain(
      'src/a.ts',
    )
    hook('claude', 'subagent-stop', { session_id: 'x', agent_type: 'leitor' })
    expect(box.statusBody().reservas.map((r: { caminho: string }) => r.caminho)).not.toContain(
      'src/a.ts',
    )
  })
})
