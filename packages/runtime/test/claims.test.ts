import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SESSION_A, SESSION_B, createSandbox, type Sandbox } from './helpers/sandbox'

let box: Sandbox

beforeEach(() => {
  box = createSandbox()
})
afterEach(() => box.cleanup())

const A = () => box.as(SESSION_A, { AGENTIS_AGENT: 'orquestrador' })
const B = () => box.as(SESSION_B, { AGENTIS_AGENT: 'revisor' })

describe('reservas', () => {
  it('reserva conflitante dá 10 com o dono', () => {
    expect(box.run(['claim', 'src/a.ts'], { env: A() }).code).toBe(0)
    const result = box.run(['claim', 'src/a.ts', '--json'], { env: B() })
    expect(result.code).toBe(10)
    const body = JSON.parse(result.stdout) as {
      conflitos: { agente: string; sessao: string; caminho: string }[]
    }
    expect(body.conflitos[0]).toMatchObject({
      agente: 'orquestrador',
      sessao: SESSION_A,
      caminho: 'src/a.ts',
    })
  })

  it('release libera para outra sessão', () => {
    box.run(['claim', 'src/a.ts'], { env: A() })
    expect(box.run(['release', 'src/a.ts'], { env: A() }).code).toBe(0)
    expect(box.run(['claim', 'src/a.ts'], { env: B() }).code).toBe(0)
  })

  it('release sem argumentos libera tudo da sessão', () => {
    box.run(['claim', 'src/a.ts', 'src/b.ts'], { env: A() })
    const out = JSON.parse(box.run(['release', '--json'], { env: A() }).stdout) as {
      liberados: string[]
    }
    expect(out.liberados.sort()).toEqual(['src/a.ts', 'src/b.ts'])
  })

  it('--esperar concede quando o outro libera', async () => {
    box.run(['claim', 'src/a.ts'], { env: A() })
    const waiting = box.runAsync(['claim', 'src/a.ts', '--esperar', '20'], { env: B() })
    await new Promise((resolve) => setTimeout(resolve, 1500))
    box.run(['release'], { env: A() })
    expect((await waiting).code).toBe(0)
  })

  it('prazo vencido: a reserva é assumida', () => {
    box.appendRawEvent({
      sessao: 's-cccccccccccccccc',
      agente: 'fantasma',
      tipo: 'reservou',
      arquivos: [{ caminho: 'src/a.ts' }],
      expira: new Date(Date.now() - 60000).toISOString(),
    })
    expect(box.run(['claim', 'src/a.ts'], { env: A() }).code).toBe(0)
  })

  it('sessão com pid morto: assume com aviso reserva-assumida', () => {
    box.run(['claim', 'src/a.ts'], { env: B() })
    const file = box.path('.agentis', 'run', 'sessoes', SESSION_B, 'sessao.json')
    const session = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    fs.writeFileSync(file, JSON.stringify({ ...session, pid: 2147483646 }))
    expect(box.run(['claim', 'src/a.ts'], { env: A() }).code).toBe(0)
    const warning = box.eventsOf('aviso').find((e) => e.motivo === 'reserva-assumida')
    expect(warning).toBeDefined()
  })

  it('é tudo ou nada', () => {
    box.run(['claim', 'src/b.ts'], { env: B() })
    expect(box.run(['claim', 'src/a.ts', 'src/b.ts'], { env: A() }).code).toBe(10)
    expect(box.run(['claim', 'src/a.ts'], { env: B() }).code).toBe(0)
    expect(box.statusBody(A()).reservas).toHaveLength(2)
  })

  it('a edição renova o prazo da reserva', () => {
    box.run(['claim', 'src/a.ts', '--minutos', '1'], { env: A() })
    const before = box.statusBody().reservas[0]?.expira ?? ''
    box.write('src/a.ts', 'export const a = 2\n')
    const hook = box.run(['guard', 'claude', 'post-edit'], {
      env: A(),
      input: JSON.stringify({
        session_id: 'x',
        tool_name: 'Edit',
        tool_input: { file_path: 'src/a.ts' },
      }),
    })
    expect(hook.code).toBe(0)
    const after = box.statusBody().reservas[0]?.expira ?? ''
    expect(new Date(after).getTime()).toBeGreaterThan(new Date(before).getTime())
  })

  it('valida --minutos e exige arquivos', () => {
    expect(box.run(['claim', 'src/a.ts', '--minutos', '61'], { env: A() }).code).toBe(2)
    expect(box.run(['claim'], { env: A() }).code).toBe(2)
  })
})
