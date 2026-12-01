import fs from 'node:fs'
import os from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SESSION_A, createSandbox, type Sandbox } from './helpers/sandbox'

let box: Sandbox
let env: Record<string, string>

beforeEach(() => {
  box = createSandbox({ modo: 'sessoes' })
  env = box.installFakeCli()
})
afterEach(() => box.cleanup())

interface Report {
  ok: boolean
  itens: { estado: string; nome: string; detalhe: string }[]
}

function doctor(...args: string[]): { code: number; report: Report; text: string } {
  const result = box.run(['doctor', '--json', ...args], { env })
  return { code: result.code, report: JSON.parse(result.stdout) as Report, text: result.stdout }
}

const find = (report: Report, prefix: string) =>
  report.itens.find((item) => item.nome.startsWith(prefix))

describe('doctor', () => {
  it('tudo certo com os CLIs falsos: ✓ nos itens locais e saída 0', () => {
    const { code, report } = doctor()
    expect(report.itens.filter((i) => i.estado === 'falha')).toEqual([])
    expect(code).toBe(0)
    expect(find(report, 'servidor MCP')?.detalhe).toBe('12 ferramentas')
    expect(find(report, 'CLI claude')?.estado).toBe('ok')
    expect(find(report, 'delegar iniciar --simular (claude)')?.estado).toBe('ok')
    expect(find(report, 'Codex: ganchos')?.detalhe).toContain('/hooks')
    expect(JSON.parse(fs.readFileSync(box.trusted('ferramentas.json'), 'utf8'))).toEqual({
      codex: { ephemeral: true },
    })
  })

  it('imprime ✓ e ✗ em texto', () => {
    const result = box.run(['doctor'], { env })
    expect(result.stdout).toContain('✓ Node 18 ou mais novo')
  })

  it('bin/agentis.mjs alterado dá ✗ no manifesto', () => {
    fs.appendFileSync(box.path('.agentis', 'bin', 'agentis.mjs'), '\n// mexi\n')
    const { code, report } = doctor()
    expect(code).toBe(1)
    expect(find(report, 'manifesto contra')).toMatchObject({
      estado: 'falha',
      detalhe: 'bin/agentis.mjs',
    })
  })

  it('lock velho dá ✗ e --reparar resolve', () => {
    fs.mkdirSync(box.path('.agentis', 'bus', 'lock.d'), { recursive: true })
    fs.writeFileSync(
      box.path('.agentis', 'bus', 'lock.d', 'owner.json'),
      JSON.stringify({
        pid: process.pid,
        host: os.hostname(),
        nonce: 'n',
        expira: new Date(Date.now() - 5000).toISOString(),
      }),
    )
    const first = doctor()
    expect(first.code).toBe(1)
    expect(find(first.report, 'lock')?.estado).toBe('falha')
    const repaired = doctor('--reparar')
    expect(repaired.code).toBe(0)
    expect(fs.existsSync(box.path('.agentis', 'bus', 'lock.d'))).toBe(false)
  })

  it('--reparar reconstrói o estado e marca sessões mortas', () => {
    box.run(['claim', 'src/a.ts'], { env: box.as(SESSION_A) })
    const file = box.path('.agentis', 'run', 'sessoes', SESSION_A, 'sessao.json')
    const session = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    fs.writeFileSync(file, JSON.stringify({ ...session, pid: 2147483646 }))
    fs.writeFileSync(box.path('.agentis', 'bus', 'estado.json'), '{"v":1,"ultimoSeq":0}')
    const before = doctor()
    expect(find(before.report, 'estado contra')?.estado).toBe('falha')
    expect(find(before.report, 'sessões ativas com pid morto')?.estado).toBe('falha')
    const after = doctor('--reparar')
    expect(after.code).toBe(0)
    expect((JSON.parse(fs.readFileSync(file, 'utf8')) as { status: string }).status).toBe(
      'abandonada',
    )
  })

  it('PATH vazio: os CLIs ficam ✗', () => {
    const result = box.run(['doctor', '--json'], { env: { PATH: '' } })
    const report = JSON.parse(result.stdout) as Report
    expect(result.code).toBe(1)
    expect(find(report, 'CLI claude')?.estado).toBe('falha')
    expect(find(report, 'CLI codex')?.estado).toBe('falha')
  })

  it('--limpar apaga logs antigos', () => {
    const old = box.path('.agentis', 'logs', 't-antigo')
    fs.mkdirSync(old, { recursive: true })
    fs.writeFileSync(`${old}/x.log`, 'x')
    const past = new Date(Date.now() - 9 * 24 * 3600 * 1000)
    fs.utimesSync(old, past, past)
    fs.mkdirSync(box.path('.agentis', 'logs', 't-novo'), { recursive: true })
    doctor('--limpar')
    expect(fs.existsSync(old)).toBe(false)
    expect(fs.existsSync(box.path('.agentis', 'logs', 't-novo'))).toBe(true)
  })

  it('sem git: aviso', () => {
    fs.rmSync(box.path('.git'), { recursive: true, force: true })
    const { report } = doctor()
    expect(find(report, 'repositório git')?.estado).toBe('aviso')
  })

  it('fora de um projeto Agentis: ✗ e código 1', () => {
    const outside = fs.mkdtempSync(`${os.tmpdir()}/agentis-vazio-`)
    try {
      const result = box.run(['doctor'], { cwd: outside, env })
      expect(result.code).toBe(1)
      expect(result.stdout).toContain('Não achei .agentis/agentis.json')
    } finally {
      fs.rmSync(outside, { recursive: true, force: true })
    }
  })
})
