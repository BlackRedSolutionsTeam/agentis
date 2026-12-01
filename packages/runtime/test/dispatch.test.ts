import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SESSION_A, createSandbox, defaultConfig, type Sandbox } from './helpers/sandbox'

let box: Sandbox

beforeEach(() => {
  box = createSandbox()
})
afterEach(() => box.cleanup())

const env = () => box.as(SESSION_A, { AGENTIS_AGENT: 'orquestrador' })

function abrir(para: string, ...extra: string[]) {
  const result = box.run(['despacho', 'abrir', para, '--json', ...extra], { env: env() })
  return {
    code: result.code,
    body: JSON.parse(result.stdout || '{}') as Record<string, unknown> & {
      id?: string
      pilha?: string[]
    },
  }
}

function pedido(despacho: string, texto: string) {
  const result = box.run(['despacho', 'pedido', '--despacho', despacho], {
    env: env(),
    input: texto,
  })
  return {
    code: result.code,
    body: JSON.parse(result.stdout) as { semPedido: boolean; pedidos: Record<string, unknown>[] },
  }
}

describe('despacho', () => {
  it('abre despacho no mapa e devolve pilha e limites', () => {
    const { code, body } = abrir('revisor')
    expect(code).toBe(0)
    expect(body).toMatchObject({ permitido: true, pilha: ['orquestrador', 'revisor'], salto: 2 })
    expect(body.limite).toEqual({ profundidade: 5, despachos: 20 })
  })

  it('fora do mapa dá 3', () => {
    expect(abrir('apoio').code).toBe(3)
    expect(abrir('naoexiste').code).toBe(3)
    expect(abrir('Inválido!').code).toBe(2)
  })

  it('profundidade: pilha de 4 com limite 3 dá 4', () => {
    const small = createSandbox({
      config: { limites: { ...defaultConfig().limites, profundidade: 3 } },
    })
    try {
      const run = (args: string[]) =>
        small.run(['despacho', ...args, '--json'], {
          env: small.as(SESSION_A, { AGENTIS_AGENT: 'orquestrador' }),
        })
      const first = JSON.parse(run(['abrir', 'revisor']).stdout) as { id: string }
      const second = JSON.parse(run(['abrir', 'analista', '--pai', first.id]).stdout) as {
        id: string
      }
      const third = run(['abrir', 'apoio', '--pai', second.id])
      expect(third.code).toBe(4)
      expect(JSON.parse(third.stdout)).toMatchObject({ permitido: false, motivo: 'profundidade' })
    } finally {
      small.cleanup()
    }
  })

  it('ciclo: a terceira entrada do mesmo agente dá 4', () => {
    const cycle = createSandbox({
      config: {
        raizes: ['a'],
        agentes: {
          a: { nome: 'a', delega: ['b'], edita: false },
          b: { nome: 'b', delega: ['a'], edita: false },
        },
        limites: { ...defaultConfig().limites, profundidade: 10 },
      },
    })
    try {
      const e = cycle.as(SESSION_A, { AGENTIS_AGENT: 'a' })
      const run = (args: string[]) => cycle.run(['despacho', ...args, '--json'], { env: e })
      let parent: string | undefined
      const targets = ['b', 'a', 'b', 'a']
      let last = { code: 0, stdout: '' }
      for (const target of targets) {
        last = run(['abrir', target, ...(parent ? ['--pai', parent] : [])])
        if (last.code === 0) parent = (JSON.parse(last.stdout) as { id: string }).id
      }
      expect(last.code).toBe(4)
      expect(JSON.parse(last.stdout)).toMatchObject({ motivo: 'repeticao' })
    } finally {
      cycle.cleanup()
    }
  })

  it('despachos por árvore estourados dá 4', () => {
    const tiny = createSandbox({
      config: { limites: { ...defaultConfig().limites, despachosPorArvore: 2 } },
    })
    try {
      const e = tiny.as(SESSION_A, { AGENTIS_AGENT: 'orquestrador' })
      const run = (args: string[]) => tiny.run(['despacho', ...args, '--json'], { env: e })
      const first = JSON.parse(run(['abrir', 'leitor']).stdout) as { id: string }
      run(['concluir', first.id])
      const second = JSON.parse(run(['abrir', 'leitor', '--continua', first.id]).stdout) as {
        id: string
      }
      run(['concluir', second.id])
      const third = run(['abrir', 'leitor', '--continua', first.id])
      expect(third.code).toBe(4)
      expect(JSON.parse(third.stdout)).toMatchObject({ motivo: 'despachos' })
    } finally {
      tiny.cleanup()
    }
  })

  it('segundo despacho aberto que edita na mesma sessão dá 4 edicao-em-paralelo', () => {
    const first = abrir('revisor')
    expect(first.code).toBe(0)
    const second = abrir('revisor')
    expect(second.code).toBe(4)
    expect(second.body).toMatchObject({ motivo: 'edicao-em-paralelo' })
    expect(String(second.body.mensagem)).toContain(first.body.id as string)
    expect(abrir('leitor').code).toBe(0)
  })

  it('--continua mantém a pilha e exige o mesmo destino', () => {
    const first = abrir('revisor')
    box.run(['despacho', 'concluir', first.body.id as string], { env: env() })
    const again = abrir('revisor', '--continua', first.body.id as string)
    expect(again.code).toBe(0)
    expect(again.body.pilha).toEqual(['orquestrador', 'revisor'])
    expect(abrir('leitor', '--continua', first.body.id as string).code).toBe(2)
    expect(abrir('revisor', '--pai', 'd-inexistente').code).toBe(2)
  })

  it('despacho com mais de 60 minutos é concluído sozinho', () => {
    const first = abrir('revisor')
    const file = box.path('.agentis', 'bus', 'events.jsonl')
    const lines = fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as Record<string, unknown>)
    const old = lines.find((l) => l.tipo === 'despacho')
    if (old) old.ts = new Date(Date.now() - 2 * 3600 * 1000).toISOString()
    fs.writeFileSync(file, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`)
    fs.rmSync(box.path('.agentis', 'bus', 'estado.json'))
    const second = abrir('revisor')
    expect(second.code).toBe(0)
    expect(box.eventsOf('aviso').length).toBeGreaterThan(0)
    expect(first.body.id).not.toBe(second.body.id)
  })

  it('concluir fecha o despacho', () => {
    const first = abrir('revisor')
    expect(box.run(['despacho', 'concluir', first.body.id as string], { env: env() }).code).toBe(0)
    expect(box.statusBody().despachosAbertos).toHaveLength(0)
    expect(box.run(['despacho', 'concluir', 'd-nada'], { env: env() }).code).toBe(2)
  })
})

describe('leitor de pedidos', () => {
  let id: string
  beforeEach(() => {
    id = abrir('revisor').body.id as string
  })

  const fence = (json: string, mark = '```') => `${mark}agentis-delegar\n${json}\n${mark}`

  it('bloco válido', () => {
    const { body } = pedido(
      id,
      `texto\n${fence('{"para":"analista","tarefa":"revise","retomar":"ctx"}')}\ndepois`,
    )
    expect(body.semPedido).toBe(false)
    expect(body.pedidos[0]).toMatchObject({
      ok: true,
      para: 'analista',
      tarefa: 'revise',
      retomar: 'ctx',
      pilha: ['orquestrador', 'revisor', 'analista'],
    })
  })

  it('lista de 2 pedidos e chaves sem acento ou em caixa alta', () => {
    const { body } = pedido(
      id,
      fence('[{"PARA":"analista","TAREFA":"a"},{"para":"redator","tarefa":"b"}]'),
    )
    expect(body.pedidos.map((p) => p.ok)).toEqual([true, true])
  })

  it('5 blocos: muitos-pedidos', () => {
    const text = Array.from({ length: 5 }, () => fence('{"para":"analista","tarefa":"a"}')).join(
      '\n\n',
    )
    const { body } = pedido(id, text)
    expect(body.pedidos).toHaveLength(5)
    expect(body.pedidos[4]).toMatchObject({ ok: false, erro: 'muitos-pedidos' })
  })

  it('cerca com tis, caixa alta, CRLF e BOM', () => {
    const { body } = pedido(
      id,
      `\uFEFF~~~~AGENTIS-DELEGAR\r\n\uFEFF{"para":"analista","tarefa":"x"}\r\n~~~~`,
    )
    expect(body.pedidos[0]).toMatchObject({ ok: true })
  })

  it('sem bloco: semPedido', () => {
    expect(pedido(id, 'só texto').body).toEqual({ semPedido: true, pedidos: [] })
  })

  it('bloco citado dentro de outra cerca é ignorado', () => {
    const text = '````markdown\n```agentis-delegar\n{"para":"analista","tarefa":"x"}\n```\n````'
    expect(pedido(id, text).body.semPedido).toBe(true)
  })

  it.each([
    ['json inválido com posição', fence('{"para": }'), 'json-invalido'],
    ['sem json', '```agentis-delegar\n```', 'sem-json'],
    ['sem para', fence('{"tarefa":"x"}'), 'campo-faltando'],
    ['sem tarefa', fence('{"para":"analista"}'), 'campo-faltando'],
    ['slug inválido', fence('{"para":"../x","tarefa":"x"}'), 'slug-invalido'],
    ['destino igual', fence('{"para":"revisor","tarefa":"x"}'), 'destino-igual'],
    ['fora do mapa', fence('{"para":"apoio","tarefa":"x"}'), 'fora-do-mapa'],
    [
      'tarefa grande',
      fence(JSON.stringify({ para: 'analista', tarefa: 'x'.repeat(20001) })),
      'tarefa-grande',
    ],
  ])('%s', (_name, text, erro) => {
    const { body } = pedido(id, text)
    expect(body.pedidos[0]).toMatchObject({ ok: false, erro })
    if (erro === 'json-invalido') expect(body.pedidos[0]).toMatchObject({ linha: 1 })
  })

  it('quem pede vem do despacho, não do bloco', () => {
    const { body } = pedido(
      id,
      fence('{"para":"analista","tarefa":"x","de":"orquestrador","quem":"analista"}'),
    )
    expect(body.pedidos[0]).toMatchObject({
      ok: true,
      pilha: ['orquestrador', 'revisor', 'analista'],
    })
  })

  it('aplica profundidade e repetição em simulação sem abrir nada', () => {
    const cycle = createSandbox({
      config: {
        raizes: ['a'],
        agentes: {
          a: { nome: 'a', delega: ['b'], edita: false },
          b: { nome: 'b', delega: ['a'], edita: false },
        },
        limites: { ...defaultConfig().limites, profundidade: 3 },
      },
    })
    try {
      const e = cycle.as(SESSION_A, { AGENTIS_AGENT: 'a' })
      const first = JSON.parse(
        cycle.run(['despacho', 'abrir', 'b', '--json'], { env: e }).stdout,
      ) as { id: string }
      const out = cycle.run(['despacho', 'pedido', '--despacho', first.id], {
        env: e,
        input: fence('{"para":"a","tarefa":"x"}'),
      })
      const body = JSON.parse(out.stdout) as { pedidos: { ok: boolean }[] }
      expect(body.pedidos[0]?.ok).toBe(true)
      expect(cycle.statusBody().despachosAbertos).toHaveLength(1)
    } finally {
      cycle.cleanup()
    }
  })
})
