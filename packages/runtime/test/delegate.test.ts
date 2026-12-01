import fs from 'node:fs'
import { expect, it } from 'vitest'
import { defaultConfig } from './helpers/sandbox'
import {
  alive,
  box,
  env,
  estado,
  finish,
  logs,
  posix,
  sessionsBox,
  start,
  task,
  until,
  useDelegateSandbox,
} from './helpers/delegate'

useDelegateSandbox()

posix('delegar (CLI falso): níveis e limites', () => {
  it('iniciar volta rápido, esperar dá 20 e depois 0, e resultado repete', async () => {
    const started = Date.now()
    const begun = start('orquestrador', 'FAKE:espera=4')
    expect(Date.now() - started).toBeLessThan(2000)
    expect(begun.code).toBe(0)
    expect(begun.stdout).toMatch(
      /^delegacao: g-[a-z2-7]{12}\nagente: orquestrador \(claude\)\nstatus: rodando\nPróximo: node \.agentis\/bin\/agentis\.mjs delegar esperar g-/,
    )
    const early = box.run(['delegar', 'esperar', begun.id, '--segundos', '1'], { env })
    expect(early.code).toBe(20)
    expect(early.stdout).toContain('ainda rodando')
    const done = await finish(begun.id)
    expect(done.code).toBe(0)
    expect(done.stdout.trim()).toBe('ok:orquestrador')
    const again = box.run(['delegar', 'resultado', begun.id], { env })
    expect(again).toMatchObject({ code: 0 })
    expect(again.stdout.trim()).toBe('ok:orquestrador')
  })

  it('seis níveis com profundidade 6 concluem e o sétimo é recusado sem processo', async () => {
    box.cleanup()
    sessionsBox({ config: { limites: { ...defaultConfig().limites, profundidade: 6 } } })
    const chain = ['revisor', 'analista', 'apoio', 'quinto', 'sexto', 'setimo']
    const begun = start('orquestrador', chain.map((slug) => `delegue: ${slug}`).join('\n'))
    const done = await finish(begun.id, 120)
    expect(done.code).toBe(0)
    expect(done.stdout).toContain('ok:sexto|recusou:4')
    const agents = logs().map((entry) => entry.env.AGENTIS_AGENT)
    expect(agents).toEqual(['orquestrador', 'revisor', 'analista', 'apoio', 'quinto', 'sexto'])
    expect(logs().map((entry) => entry.env.AGENTIS_DEPTH)).toEqual(['1', '2', '3', '4', '5', '6'])
    expect(logs()[5]?.env.AGENTIS_STACK).toBe('orquestrador,revisor,analista,apoio,quinto,sexto')
    expect(agents).not.toContain('setimo')
  }, 150000)

  it('com profundidade 5 o sexto nível é recusado com 4', async () => {
    const chain = ['revisor', 'analista', 'apoio', 'quinto', 'sexto']
    const begun = start('orquestrador', chain.map((slug) => `delegue: ${slug}`).join('\n'))
    const done = await finish(begun.id, 120)
    expect(done.stdout).toContain('ok:quinto|recusou:4')
    expect(logs().map((entry) => entry.env.AGENTIS_AGENT)).not.toContain('sexto')
  }, 150000)

  it('ciclo A→B→A→B: o terceiro A é recusado', async () => {
    box.cleanup()
    sessionsBox({
      config: {
        raizes: ['a'],
        agentes: {
          a: { nome: 'a', delega: ['b'], edita: true },
          b: { nome: 'b', delega: ['a'], edita: true },
        },
        limites: { ...defaultConfig().limites, profundidade: 10 },
      },
    })
    const begun = start('a', 'delegue: b\ndelegue: a\ndelegue: b\ndelegue: a')
    const done = await finish(begun.id, 120)
    expect(done.stdout).toContain('recusou:4')
    expect(logs().map((entry) => entry.env.AGENTIS_AGENT)).toEqual(['a', 'b', 'a', 'b'])
  }, 150000)

  it('teto de despachos por árvore (20) e sessões vivas', async () => {
    const root = start('orquestrador', 'FAKE:dorme')
    expect(await until(() => logs().length === 1, 15000)).toBe(true)
    const info = estado(root.id) as { trace: string; sessaoFilha: string }
    for (let index = 0; index < 19; index += 1) {
      const id = `g-${'a'.repeat(11)}${String.fromCharCode(97 + (index % 26))}`
      fs.mkdirSync(box.trusted('delegacoes', id), { recursive: true })
      fs.writeFileSync(
        box.trusted('delegacoes', id, 'estado.json'),
        JSON.stringify({
          id,
          trace: info.trace,
          status: 'concluida',
          fim: new Date().toISOString(),
        }),
      )
    }
    const file = task('filho', 'FAKE:ok')
    const refused = box.run(
      ['delegar', 'iniciar', 'revisor', '--sessao', info.sessaoFilha, '--arquivo', file],
      { env },
    )
    expect(refused.code).toBe(4)
    expect(refused.stderr).toContain('árvore')
    box.run(['delegar', 'cancelar', root.id], { env })
  })

  it('sessões vivas no projeto', () => {
    box.cleanup()
    sessionsBox({ config: { limites: { ...defaultConfig().limites, sessoesVivas: 2 } } })
    start('orquestrador', 'FAKE:dorme')
    start('orquestrador', 'FAKE:dorme')
    const third = start('orquestrador', 'FAKE:dorme')
    expect(third.code).toBe(4)
    expect(third.stderr).toContain('sessões vivas')
  })

  it('ritmo: a 11ª delegação no minuto é recusada', () => {
    box.cleanup()
    sessionsBox({ config: { limites: { ...defaultConfig().limites, sessoesVivas: 16 } } })
    for (let index = 0; index < 10; index += 1)
      expect(start('orquestrador', 'FAKE:ok').code, String(index)).toBe(0)
    const eleventh = start('orquestrador', 'FAKE:ok')
    expect(eleventh.code).toBe(4)
    expect(eleventh.stderr).toContain('último minuto')
  }, 120000)

  it('cancelar com 3 níveis derruba todos em até 15 s', async () => {
    const begun = start(
      'orquestrador',
      'FAKE:sem-esperar\nFAKE:dorme\ndelegue: revisor\nFAKE:sem-esperar\nFAKE:dorme\ndelegue: analista\nFAKE:dorme',
    )
    expect(await until(() => logs().length === 3, 30000)).toBe(true)
    const pids = logs().map((entry) => entry.pid)
    const cancelled = box.run(['delegar', 'cancelar', begun.id], { env })
    expect(cancelled.code).toBe(0)
    expect(await until(() => pids.every((pid) => !alive(pid)), 15000)).toBe(true)
    const ids = fs.readdirSync(box.trusted('delegacoes'))
    await until(() => ids.every((id) => estado(id).status !== 'rodando'), 15000)
    expect(ids.map((id) => estado(id).status)).toEqual(Array(3).fill('cancelada'))
    expect(box.run(['delegar', 'resultado', begun.id], { env }).code).toBe(8)
  }, 90000)

  it('pai encerrado: o descendente vira cancelada', async () => {
    const begun = start('orquestrador', 'FAKE:sem-esperar\ndelegue: revisor\nFAKE:dorme')
    expect(begun.code).toBe(0)
    expect(await until(() => logs().length === 2, 30000)).toBe(true)
    const childPid = logs()[1]?.pid as number
    expect(await until(() => !alive(childPid), 20000)).toBe(true)
    const ids = fs.readdirSync(box.trusted('delegacoes'))
    await until(() => ids.every((id) => estado(id).status !== 'rodando'), 10000)
    const statuses = ids.map((id) => estado(id).status).sort()
    expect(statuses).toEqual(['cancelada', 'concluida'])
  }, 90000)

  it('cancelar por quem não iniciou é recusado', async () => {
    const begun = start('orquestrador', 'FAKE:dorme')
    expect(await until(() => logs().length === 1, 15000)).toBe(true)
    const other = box.run(['delegar', 'cancelar', begun.id], {
      env: { ...env, AGENTIS_SESSION: 's-zzzzzzzzzzzzzzzz' },
    })
    expect(other.code).toBe(2)
    expect(box.run(['delegar', 'cancelar', begun.id], { env }).code).toBe(0)
  })
})
