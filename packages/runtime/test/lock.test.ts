import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SESSION_A, createSandbox, type Sandbox } from './helpers/sandbox'

let box: Sandbox

beforeEach(() => {
  box = createSandbox()
})
afterEach(() => box.cleanup())

function deadPid(): number {
  const child = spawnSync(process.execPath, ['-e', '0'])
  return child.pid
}

function writeLock(owner: Record<string, unknown>): void {
  fs.mkdirSync(box.path('.agentis', 'bus', 'lock.d'), { recursive: true })
  fs.writeFileSync(box.path('.agentis', 'bus', 'lock.d', 'owner.json'), JSON.stringify(owner))
}

describe('lock e anexo concorrente', () => {
  it('8 processos x 50 posts geram só linhas válidas com seq contínuo', async () => {
    const perProcess = process.platform === 'win32' ? 25 : 50
    const script = `
      const { spawnSync } = require('node:child_process')
      for (let i = 0; i < ${perProcess}; i += 1) {
        const r = spawnSync(process.execPath, [${JSON.stringify(box.script)}, 'post', 'comecou', '--resumo', 'p' + process.env.N + '-' + i], { env: process.env })
        if (r.status !== 0) { process.stderr.write(String(r.stderr)); process.exit(1) }
      }
    `
    const runs = Array.from(
      { length: 8 },
      (_, index) =>
        new Promise<number>((resolve) => {
          const child = spawn(process.execPath, ['-e', script], {
            cwd: box.dir,
            env: {
              ...process.env,
              AGENTIS_SESSION: `s-${String.fromCharCode(97 + index).repeat(16)}`,
              N: String(index),
              AGENTIS_LOCK_WAIT_MS: '30000',
            },
            stdio: 'inherit',
          })
          child.on('close', (code) => resolve(code ?? -1))
        }),
    )
    expect(await Promise.all(runs)).toEqual(Array(8).fill(0))
    const lines = fs
      .readFileSync(box.path('.agentis', 'bus', 'events.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
    const events = lines.map((line) => JSON.parse(line) as { seq: number; tipo: string })
    expect(events.map((e) => e.seq)).toEqual(events.map((_, index) => index + 1))
    expect(events.filter((e) => e.tipo === 'comecou')).toHaveLength(8 * perProcess)
  }, 180000)

  it('retoma lock de pid morto', () => {
    writeLock({
      pid: deadPid(),
      host: os.hostname(),
      nonce: 'x',
      criado: 'a',
      expira: new Date(Date.now() + 60000).toISOString(),
    })
    const result = box.run(['post', 'comecou', '--resumo', 'ok'], { env: box.as(SESSION_A) })
    expect(result.code).toBe(0)
    expect(fs.existsSync(box.path('.agentis', 'bus', 'lock.d'))).toBe(false)
  })

  it('retoma lock vencido mesmo com dono vivo', () => {
    writeLock({
      pid: process.pid,
      host: os.hostname(),
      nonce: 'x',
      criado: 'a',
      expira: new Date(Date.now() - 1000).toISOString(),
    })
    expect(box.run(['post', 'comecou', '--resumo', 'ok'], { env: box.as(SESSION_A) }).code).toBe(0)
  })

  it('dono vivo e não vencido dá código 7 depois da espera', () => {
    writeLock({
      pid: process.pid,
      host: os.hostname(),
      nonce: 'x',
      criado: 'a',
      expira: new Date(Date.now() + 60000).toISOString(),
    })
    const started = Date.now()
    const result = box.run(['post', 'comecou', '--resumo', 'ok'], {
      env: box.as(SESSION_A, { AGENTIS_LOCK_WAIT_MS: '300' }),
    })
    expect(result.code).toBe(7)
    expect(result.stderr).toContain('doctor')
    expect(Date.now() - started).toBeGreaterThanOrEqual(250)
  })

  it('AGENTIS_LOCK_WAIT_MS inválida dá código 2 no CLI', () => {
    expect(box.run(['status'], { env: { AGENTIS_LOCK_WAIT_MS: '5' } }).code).toBe(0)
    expect(
      box.run(['post', 'comecou', '--resumo', 'a'], {
        env: box.as(SESSION_A, { AGENTIS_LOCK_WAIT_MS: '5' }),
      }).code,
    ).toBe(2)
  })

  it('linha anexada sem atualizar o estado é reconstruída no próximo comando', () => {
    box.run(['post', 'comecou', '--resumo', 'um'], { env: box.as(SESSION_A) })
    const before = box.events().length
    box.appendRawEvent({
      sessao: 's-bbbbbbbbbbbbbbbb',
      tipo: 'reservou',
      arquivos: [{ caminho: 'src/b.ts' }],
      expira: new Date(Date.now() + 600000).toISOString(),
      agente: 'x',
    })
    const result = box.run(['post', 'comecou', '--resumo', 'dois'], { env: box.as(SESSION_A) })
    expect(result.code).toBe(0)
    const events = box.events()
    expect(events.at(-1)?.seq).toBe(before + 2)
    const state = JSON.parse(box.read('.agentis/bus/estado.json')) as {
      ultimoSeq: number
      reservas: Record<string, unknown>
    }
    expect(state.ultimoSeq).toBe(before + 2)
    expect(Object.values(state.reservas)).toHaveLength(1)
  })
})
