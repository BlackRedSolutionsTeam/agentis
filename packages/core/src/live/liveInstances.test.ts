import { describe, expect, it } from 'vitest'
import { applyOps, opSchema } from '../commands'
import { liveRunReportSchema, liveRunSchema, type LiveRun } from '../contract/live'
import { createWorkspace } from '../workspaceOps'
import type { Workspace } from '../types'
import { liveRunReport } from './liveReport'
import {
  LIVE_LIMITS,
  applyLiveReport,
  applyLiveReports,
  instanceNumber,
  liveTeamOf,
  parseInstanceRef,
  startLiveRun,
  type LiveReport,
} from './liveRun'
import { progressHint } from './progressHints'

const T0 = Date.parse('2026-12-02T12:00:00.000Z')

let counter = 0
function at(seconds = 0) {
  counter += 1
  return { entryId: `e${counter}`, now: new Date(T0 + seconds * 1000).toISOString() }
}

function stagedTeam(): Workspace {
  const created = createWorkspace('Revisão')
  if (!created.ok) throw new Error(created.error.message)
  const result = applyOps(
    created.value,
    [
      { op: 'create_agent', name: 'Orquestrador', description: 'Coordena.' },
      { op: 'create_agent', name: 'Revisor', description: 'Revisa.' },
      { op: 'create_agent', name: 'Juiz', description: 'Julga.' },
      { op: 'delegate', from: 'orquestrador', to: 'revisor', step: 1 },
      { op: 'delegate', from: 'orquestrador', to: 'juiz', step: 2 },
    ].map((item) => opSchema.parse(item)),
  )
  if (!result.ok) throw new Error(result.error.message)
  return result.value.workspace
}

function startRun(): LiveRun {
  return startLiveRun(
    {
      id: 'run-1',
      title: 'Revisão do PR',
      goal: '',
      workflowId: 'wf',
      clientName: 'Claude Code',
      demo: false,
      team: liveTeamOf(stagedTeam()),
    },
    at(0),
  ).run
}

function report(run: LiveRun, input: LiveReport, seconds = 0): LiveRun {
  const result = applyLiveReport(run, input, at(seconds))
  if (!result.ok) throw new Error(result.error.message)
  return result.value.run
}

describe('parseInstanceRef', () => {
  it('lê slug e número, com ou sem espaço', () => {
    expect(parseInstanceRef('juiz#2')).toEqual({ base: 'juiz', index: 2 })
    expect(parseInstanceRef('Juiz #12')).toEqual({ base: 'Juiz', index: 12 })
    expect(parseInstanceRef('juiz')).toBeNull()
    expect(parseInstanceRef('#2')).toBeNull()
    expect(parseInstanceRef('juiz#dois')).toBeNull()
  })
})

describe('instâncias no Ao vivo', () => {
  it('o primeiro relato de slug#n cria a instância com os dados do agente base', () => {
    const run = report(startRun(), { agent: 'juiz#2', status: 'working', progress: 10 })
    const base = run.agents.find((agent) => agent.key === 'juiz')
    const instance = run.agents.find((agent) => agent.key === 'juiz#2')
    expect(instance).toMatchObject({
      name: 'Juiz #2',
      color: base?.color,
      icon: base?.icon,
      role: base?.role,
      step: base?.step,
      instanceOf: 'juiz',
      status: 'working',
      progress: 10,
      position: null,
    })
    expect(base?.instanceOf).toBeNull()
    expect(instanceNumber(instance ?? { key: '', instanceOf: null })).toBe(2)
    expect(run.agents.map((agent) => agent.key)).toEqual([
      'orquestrador',
      'revisor',
      'juiz',
      'juiz#2',
    ])
    expect(liveRunSchema.safeParse(run).success).toBe(true)
  })

  it('a instância ganha as mesmas origens do agente base', () => {
    const run = report(startRun(), { agent: 'juiz#2', status: 'working' })
    expect(run.edges).toContainEqual({ from: 'orquestrador', to: 'juiz#2' })
    expect(run.edges.filter((edge) => edge.to === 'juiz#2')).toHaveLength(1)
    const again = report(run, { agent: 'juiz#2', progress: 50 })
    expect(again.edges).toHaveLength(run.edges.length)
    expect(again.agents).toHaveLength(run.agents.length)
  })

  it('#1 é o próprio agente e instâncias ficam juntas depois do base', () => {
    let run = report(startRun(), { agent: 'juiz#1', status: 'working' })
    expect(run.agents).toHaveLength(3)
    expect(run.agents.find((agent) => agent.key === 'juiz')?.status).toBe('working')
    run = report(run, { agent: 'revisor#3', status: 'working' })
    run = report(run, { agent: 'revisor#2', status: 'working' })
    expect(run.agents.map((agent) => agent.key)).toEqual([
      'orquestrador',
      'revisor',
      'revisor#3',
      'revisor#2',
      'juiz',
    ])
  })

  it('resolve por nome: "Juiz #2" é juiz#2', () => {
    let run = report(startRun(), { agent: 'Juiz #2', status: 'working' })
    expect(run.agents.some((agent) => agent.key === 'juiz#2')).toBe(true)
    run = report(run, { agent: 'juiz #2', status: 'done' })
    run = report(run, { agent: 'JUIZ#2', progress: 100 })
    expect(run.agents.filter((agent) => agent.instanceOf === 'juiz')).toHaveLength(1)
    expect(run.agents.find((agent) => agent.key === 'juiz#2')?.status).toBe('done')
  })

  it('slug desconhecido com #n continua recusado, com sugestão no formato da instância', () => {
    const result = applyLiveReport(startRun(), { agent: 'jui#2' }, at())
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('unknown_agent')
    if (result.error.code !== 'unknown_agent') return
    expect(result.error.suggestion).toBe('juiz#2')
    const withInstance = report(startRun(), { agent: 'juiz#2' })
    const after = applyLiveReport(withInstance, { agent: 'jui#3' }, at())
    expect(!after.ok && after.error.code === 'unknown_agent' && after.error.suggestion).toBe(
      'juiz#3',
    )
    const invented = applyLiveReport(startRun(), { agent: 'agente-1' }, at())
    expect(!invented.ok && invented.error.code).toBe('unknown_agent')
  })

  it('número fora de 2 a 99 é recusado', () => {
    for (const ref of ['juiz#0', 'juiz#100']) {
      const result = applyLiveReport(startRun(), { agent: ref }, at())
      expect(!result.ok && result.error.code).toBe('unknown_agent')
    }
    const last = applyLiveReport(startRun(), { agent: `juiz#${LIVE_LIMITS.maxInstance}` }, at())
    expect(last.ok).toBe(true)
  })

  it('instância conta no limite de agentes', () => {
    let run = startRun()
    const room = LIVE_LIMITS.agentsPerRun - run.agents.length
    run = report(run, { agent: 'juiz#2' })
    const reports = Array.from({ length: room - 1 }, (_, index) => ({
      agent: `revisor#${index + 2}`,
    }))
    const filled = applyLiveReports(run, reports, () => at())
    expect(filled.ok).toBe(true)
    if (!filled.ok) return
    expect(filled.value.run.agents).toHaveLength(LIVE_LIMITS.agentsPerRun)
    const over = applyLiveReport(filled.value.run, { agent: 'juiz#3' }, at())
    expect(!over.ok && over.error.code).toBe('agent_limit')
  })

  it('o relatório trata a instância como agente próprio da etapa do base', () => {
    let run = startRun()
    run = report(run, { agent: 'revisor', status: 'working' }, 0)
    run = report(run, { agent: 'revisor', status: 'done' }, 10)
    run = report(run, { agent: 'juiz', status: 'working' }, 10)
    run = report(run, { agent: 'juiz#2', status: 'working' }, 10)
    run = report(run, { agent: 'juiz', status: 'done', metrics: { tokensIn: 100 } }, 15)
    run = report(
      run,
      { agent: 'juiz#2', status: 'done', metrics: { tokensIn: 300, toolCalls: 4 } },
      30,
    )
    const result = liveRunReport(run)
    expect(liveRunReportSchema.safeParse(result).success).toBe(true)
    const stage = result.stages.find((item) => item.step === 2)
    expect(stage?.agents).toEqual(['juiz', 'juiz#2'])
    expect(stage?.durationMs).toBe(20_000)
    expect(result.criticalPath.agents).toEqual(['revisor', 'juiz#2'])
    expect(result.criticalPath.durationMs).toBe(30_000)
    const instance = result.agents.find((agent) => agent.key === 'juiz#2')
    expect(instance).toMatchObject({ step: 2, durationMs: 20_000, waitMs: 0 })
    expect(instance?.metrics).toMatchObject({ tokensIn: 300, toolCalls: 4 })
    expect(result.totals.tokensIn).toBe(400)
  })

  it('a dica de progresso aponta a instância que pulou para o fim', () => {
    let run = report(startRun(), { agent: 'juiz', status: 'working', progress: 5 })
    run = report(run, { agent: 'juiz#2', status: 'working', progress: 5 })
    const before = run
    const after = report(run, { agent: 'juiz#2', status: 'done' })
    const hint = progressHint(before, after)
    expect(hint).toContain('juiz#2')
    expect(hint).not.toMatch(/\bjuiz\b(?!#)/)
    const silent = progressHint(before, report(before, { agent: 'revisor#2', status: 'working' }))
    expect(silent).toContain('revisor#2 started without progress')
  })
})
