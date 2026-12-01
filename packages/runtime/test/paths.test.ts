import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { McpClient } from './helpers/mcpClient'
import { claudeEdit } from './helpers/hookInputs'
import { SESSION_A, createSandbox, type Sandbox } from './helpers/sandbox'

const BAD = [
  '../../etc/passwd',
  '/etc/passwd',
  'C:\\x',
  'C:x',
  '\\\\srv\\s',
  '\\\\?\\C:\\',
  'a/../../b',
  'arq:ads',
  'con',
  'aux.txt',
  'x.',
  'a\0b',
  'a'.repeat(1025),
  'link-fora/segredo.txt',
]

let box: Sandbox
let outside: string

beforeAll(() => {
  box = createSandbox()
  outside = fs.mkdtempSync(path.join(os.tmpdir(), 'agentis-fora-'))
  fs.writeFileSync(path.join(outside, 'segredo.txt'), 'x')
  fs.symlinkSync(outside, box.path('link-fora'))
})

afterAll(() => {
  box.cleanup()
  fs.rmSync(outside, { recursive: true, force: true })
})

describe('caminhos recusados', () => {
  it.each(BAD)('claim e check recusam %j com código 2', (input) => {
    if (input.includes('\0')) return
    expect(box.run(['claim', input], { env: box.as(SESSION_A) }).code).toBe(2)
    expect(box.run(['check', input], { env: box.as(SESSION_A) }).code).toBe(2)
  })

  it('o MCP recusa com isError', async () => {
    const client = new McpClient(box.script, box.dir, box.as(SESSION_A))
    for (const input of BAD) {
      const reply = await client.call('bus_check', { arquivos: [input] })
      expect(reply.result?.isError, input).toBe(true)
    }
    await client.close()
  })

  it('a guarda nega travessia, unidade e link simbólico para fora', () => {
    for (const input of [
      '../../etc/passwd',
      'a/../../b',
      'C:\\x',
      'con',
      'link-fora/segredo.txt',
    ]) {
      const result = box.run(['guard', 'claude', 'pre-edit'], {
        env: box.as(SESSION_A),
        input: JSON.stringify(claudeEdit(input)),
      })
      expect(result.code, input).toBe(2)
    }
  })

  it('a guarda libera caminho absoluto fora do projeto sem registrar', () => {
    const result = box.run(['guard', 'claude', 'pre-edit'], {
      env: box.as(SESSION_A),
      input: JSON.stringify(claudeEdit('/etc/passwd')),
    })
    expect(result.code).toBe(0)
    expect(box.eventsOf('reservou')).toHaveLength(0)
  })

  it('áreas protegidas são negadas e tarefas ficam livres', () => {
    expect(box.run(['check', '.agentis/lib/cli.mjs'], { env: box.as(SESSION_A) }).code).toBe(2)
    expect(box.run(['check', '.agentis/agentis.json'], { env: box.as(SESSION_A) }).code).toBe(2)
    expect(box.run(['check', '.agentis/tarefas/x.md'], { env: box.as(SESSION_A) }).code).toBe(0)
    const guard = box.run(['guard', 'claude', 'pre-edit'], {
      env: box.as(SESSION_A),
      input: JSON.stringify(claudeEdit('.agentis/bin/agentis.mjs')),
    })
    expect(guard.code).toBe(2)
    expect(guard.stderr).toContain('Área do Agentis')
  })

  it('maiúsculas e minúsculas dão a mesma chave com AGENTIS_CASE_INSENSITIVE=1', () => {
    const env = box.as(SESSION_A, { AGENTIS_CASE_INSENSITIVE: '1' })
    expect(box.run(['claim', 'src/A.ts'], { env }).code).toBe(0)
    const other = box.run(['claim', 'src/a.ts'], {
      env: { AGENTIS_SESSION: 's-bbbbbbbbbbbbbbbb', AGENTIS_CASE_INSENSITIVE: '1' },
    })
    expect(other.code).toBe(10)
  })

  it('FIFO vira nao-verificavel sem travar', () => {
    if (process.platform === 'win32') return
    expect(spawnSync('mkfifo', [box.path('canal')]).status).toBe(0)
    const result = box.run(['check', 'canal', '--json'], { env: box.as(SESSION_A) })
    expect(result.code).toBe(0)
    expect(
      (JSON.parse(result.stdout) as { arquivos: { estado: string }[] }).arquivos[0]?.estado,
    ).toBe('nao-verificavel')
  })
})
