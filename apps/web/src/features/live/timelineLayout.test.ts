import { describe, expect, it } from 'vitest'
import type { LiveRunReport, LiveRunReportAgent } from '@/shared/api/contract'
import { formatCount, formatDuration, timelineLayout } from './timelineLayout'

const T0 = Date.parse('2026-01-01T10:00:00.000Z')

function at(ms: number): string {
  return new Date(T0 + ms).toISOString()
}

function agent(
  key: string,
  step: number | null,
  start: number | null,
  end: number | null,
  extra: Partial<LiveRunReportAgent> = {},
): LiveRunReportAgent {
  return {
    key,
    name: key.toUpperCase(),
    step,
    status: 'done',
    startedAt: start === null ? null : at(start),
    finishedAt: end === null ? null : at(end),
    durationMs: start === null || end === null ? null : end - start,
    waitMs: null,
    metrics: null,
    ...extra,
  }
}

function report(
  agents: LiveRunReportAgent[],
  overrides: Partial<LiveRunReport> = {},
): LiveRunReport {
  return {
    runId: 'r1',
    title: 'Revisão',
    status: 'done',
    startedAt: at(0),
    finishedAt: at(10_000),
    durationMs: 10_000,
    agents,
    stages: [],
    criticalPath: { agents: [], durationMs: 0 },
    totals: { tokensIn: null, tokensOut: null, toolCalls: null },
    ...overrides,
  }
}

describe('formatDuration', () => {
  it('usa unidades e vírgula decimal em português', () => {
    expect(formatDuration(0)).toBe('0 ms')
    expect(formatDuration(850)).toBe('850 ms')
    expect(formatDuration(2400)).toBe('2,4 s')
    expect(formatDuration(12_400)).toBe('12 s')
    expect(formatDuration(60_000)).toBe('1 min')
    expect(formatDuration(125_000)).toBe('2 min 5 s')
    expect(formatDuration(3_720_000)).toBe('1 h 2 min')
    expect(formatDuration(7_200_000)).toBe('2 h')
    expect(formatDuration(-5)).toBe('0 ms')
  })
})

describe('formatCount', () => {
  it('separa milhares com ponto', () => {
    expect(formatCount(12_345)).toBe('12.345')
  })
})

describe('timelineLayout', () => {
  const a = agent('a', 1, 0, 4000, { waitMs: 0 })
  const b = agent('b', 1, 0, 2000, { waitMs: 0 })
  const c = agent('c', 2, 5000, 10_000, {
    waitMs: 1000,
    metrics: { durationMs: 5000, tokensIn: 1200, tokensOut: 300, toolCalls: 1 },
  })

  const base = report([a, b, c], {
    stages: [
      { step: 1, startedAt: at(0), finishedAt: at(4000), durationMs: 4000, agents: ['a', 'b'] },
      { step: 2, startedAt: at(5000), finishedAt: at(10_000), durationMs: 5000, agents: ['c'] },
    ],
    criticalPath: { agents: ['a', 'c'], durationMs: 9000 },
    totals: { tokensIn: 1200, tokensOut: 300, toolCalls: 1 },
  })

  it('posiciona as barras em porcentagem do eixo da execução', () => {
    const layout = timelineLayout(base)
    expect(layout.hasTime).toBe(true)
    expect(layout.totalLabel).toBe('10 s')
    const [first, second] = layout.stages
    expect(first?.title).toBe('Etapa 1')
    expect(first?.durationLabel).toBe('4,0 s')
    expect(first?.bars[0]).toMatchObject({ key: 'a', leftPct: 0, widthPct: 40, critical: true })
    expect(first?.bars[1]).toMatchObject({ key: 'b', widthPct: 20, critical: false })
    expect(second?.bars[0]).toMatchObject({ key: 'c', leftPct: 50, widthPct: 50, critical: true })
  })

  it('mostra a espera como faixa antes da barra', () => {
    const bar = timelineLayout(base).stages[1]?.bars[0]
    expect(bar).toMatchObject({ waitLeftPct: 40, waitWidthPct: 10, waitLabel: '1,0 s' })
  })

  it('monta eixo, caminho crítico e totais', () => {
    const layout = timelineLayout(base)
    expect(layout.ticks.map((tick) => tick.pct)).toEqual([0, 25, 50, 75, 100])
    expect(layout.ticks[2]?.label).toBe('5,0 s')
    expect(layout.criticalNames).toEqual(['A', 'C'])
    expect(layout.criticalLabel).toBe('9,0 s')
    expect(layout.totalsLabel).toBe(
      '1.200 tokens de entrada · 300 tokens de saída · 1 chamada de ferramenta',
    )
  })

  it('descreve cada barra para leitor de tela', () => {
    const bar = timelineLayout(base).stages[1]?.bars[0]
    expect(bar?.ariaLabel).toBe(
      'C, Concluído, início +5,0 s, fim +10 s, duração 5,0 s, esperou 1,0 s pela etapa anterior, no caminho crítico, 1.200 tokens de entrada · 300 tokens de saída · 1 chamada de ferramenta',
    )
  })

  it('marca agente sem tempo como sem tempo registrado', () => {
    const lost = agent('x', 1, null, null)
    const layout = timelineLayout(
      report([a, lost], {
        stages: [
          { step: 1, startedAt: at(0), finishedAt: at(4000), durationMs: 4000, agents: ['a', 'x'] },
        ],
      }),
    )
    const bar = layout.stages[0]?.bars[1]
    expect(bar).toMatchObject({ hasTime: false, widthPct: 0, durationLabel: null })
    expect(bar?.ariaLabel).toContain('sem tempo registrado')
  })

  it('sem nenhum tempo, não desenha eixo', () => {
    const layout = timelineLayout(
      report([agent('x', 1, null, null)], {
        durationMs: null,
        finishedAt: null,
        stages: [{ step: 1, startedAt: null, finishedAt: null, durationMs: null, agents: ['x'] }],
      }),
    )
    expect(layout.hasTime).toBe(false)
    expect(layout.ticks).toEqual([])
    expect(layout.totalLabel).toBeNull()
  })

  it('garante largura mínima e não passa de 100%', () => {
    const tiny = agent('t', null, 9990, 9991)
    const layout = timelineLayout(
      report([tiny], {
        stages: [
          { step: null, startedAt: at(9990), finishedAt: at(9991), durationMs: 1, agents: ['t'] },
        ],
      }),
    )
    const bar = layout.stages[0]?.bars[0]
    expect(layout.stages[0]?.title).toBe('Sem etapa')
    expect((bar?.leftPct ?? 0) + (bar?.widthPct ?? 0)).toBeLessThanOrEqual(100)
    expect(bar?.widthPct).toBeGreaterThan(0)
  })

  it('estende o eixo quando um agente passa do fim da execução', () => {
    const long = agent('l', 1, 0, 20_000)
    const layout = timelineLayout(
      report([long], {
        stages: [
          { step: 1, startedAt: at(0), finishedAt: at(20_000), durationMs: 20_000, agents: ['l'] },
        ],
      }),
    )
    expect(layout.totalLabel).toBe('20 s')
    expect(layout.stages[0]?.bars[0]?.widthPct).toBe(100)
  })

  it('cada instância tem a própria barra na etapa do agente base', () => {
    const juiz = agent('juiz', 2, 5000, 8000, { name: 'Juiz' })
    const second = agent('juiz#2', 2, 5000, 10_000, { name: 'Juiz #2' })
    const layout = timelineLayout(
      report([juiz, second], {
        stages: [
          {
            step: 2,
            startedAt: at(5000),
            finishedAt: at(10_000),
            durationMs: 5000,
            agents: ['juiz', 'juiz#2'],
          },
        ],
        criticalPath: { agents: ['juiz#2'], durationMs: 5000 },
      }),
    )
    const bars = layout.stages[0]?.bars ?? []
    expect(bars.map((bar) => bar.key)).toEqual(['juiz', 'juiz#2'])
    expect(bars[0]).toMatchObject({ leftPct: 50, widthPct: 30, critical: false })
    expect(bars[1]).toMatchObject({ name: 'Juiz #2', leftPct: 50, widthPct: 50, critical: true })
    expect(layout.criticalNames).toEqual(['Juiz #2'])
  })
})
