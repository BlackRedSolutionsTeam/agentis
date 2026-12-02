import { describe, expect, it } from 'vitest'
import { applyOps, opSchema } from '../commands'
import { liveRunReportSchema, liveRunSchema, type LiveRun } from '../contract/live'
import { createWorkspace } from '../workspaceOps'
import type { Workspace } from '../types'
import { liveRunReport } from './liveReport'
import {
  applyLiveReport,
  finishLiveRun,
  liveTeamOf,
  startLiveRun,
  type LiveReport,
} from './liveRun'

const T0 = Date.parse('2026-12-02T12:00:00.000Z')

let counter = 0
function at(seconds: number) {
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
      { op: 'create_agent', name: 'Estilo', description: 'Revisa estilo.' },
      { op: 'create_agent', name: 'Dados', description: 'Revisa dados.' },
      { op: 'create_agent', name: 'Juiz', description: 'Julga.' },
      { op: 'create_agent', name: 'Apoio', description: 'Sob demanda.' },
      { op: 'delegate', from: 'orquestrador', to: 'estilo', step: 1 },
      { op: 'delegate', from: 'orquestrador', to: 'dados', step: 1 },
      { op: 'delegate', from: 'orquestrador', to: 'juiz', step: 2 },
      { op: 'delegate', from: 'orquestrador', to: 'apoio' },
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

function report(run: LiveRun, input: LiveReport, seconds: number): LiveRun {
  const result = applyLiveReport(run, input, at(seconds))
  if (!result.ok) throw new Error(result.error.message)
  return result.value.run
}

function finishedRun(): LiveRun {
  let run = startRun()
  run = report(run, { agent: 'orquestrador', status: 'working' }, 1)
  run = report(run, { agent: 'estilo', status: 'working' }, 2)
  run = report(run, { agent: 'dados', status: 'working' }, 2)
  run = report(
    run,
    { agent: 'estilo', status: 'done', metrics: { tokensIn: 1000, toolCalls: 4 } },
    12,
  )
  run = report(run, { agent: 'dados', status: 'done', metrics: { tokensIn: 500 } }, 22)
  run = report(run, { agent: 'juiz', status: 'working' }, 25)
  run = report(
    run,
    { agent: 'juiz', status: 'done', metrics: { durationMs: 8000, tokensOut: 300 } },
    40,
  )
  const finished = finishLiveRun(run, { status: 'done', summary: 'Pronto' }, at(45))
  if (!finished.ok) throw new Error(finished.error.message)
  return finished.value.run
}

describe('etapa e métricas do Ao vivo', () => {
  it('traz a etapa de cada agente da delegação do orquestrador', () => {
    const run = startRun()
    expect(liveRunSchema.safeParse(run).success).toBe(true)
    expect(run.agents.map((agent) => [agent.key, agent.step, agent.metrics])).toEqual([
      ['orquestrador', null, null],
      ['estilo', 1, null],
      ['dados', 1, null],
      ['juiz', 2, null],
      ['apoio', null, null],
    ])
  })

  it('o último valor de cada métrica vence e valores inválidos são ajustados', () => {
    let run = startRun()
    run = report(run, { agent: 'estilo', metrics: { tokensIn: 10, toolCalls: 2 } }, 1)
    run = report(run, { agent: 'estilo', metrics: { tokensIn: 25.4, tokensOut: -3 } }, 2)
    expect(run.agents[1]?.metrics).toEqual({
      durationMs: null,
      tokensIn: 25,
      tokensOut: 0,
      toolCalls: 2,
    })
    expect(liveRunSchema.safeParse(run).success).toBe(true)
  })

  it('início só no primeiro working e fim fixo no primeiro done', () => {
    let run = startRun()
    run = report(run, { agent: 'estilo', status: 'waiting' }, 1)
    expect(run.agents[1]?.startedAt).toBeNull()
    run = report(run, { agent: 'estilo', status: 'working' }, 3)
    run = report(run, { agent: 'estilo', status: 'done' }, 9)
    run = report(run, { agent: 'estilo', metrics: { toolCalls: 7 } }, 20)
    expect(run.agents[1]).toMatchObject({
      status: 'done',
      startedAt: at(3).now,
      finishedAt: at(9).now,
      metrics: { toolCalls: 7 },
    })
  })

  it('agente criado na hora não tem etapa', () => {
    const run = startLiveRun(
      {
        id: 'r',
        title: 't',
        goal: '',
        workflowId: null,
        clientName: 'c',
        demo: false,
        team: null,
      },
      at(0),
    ).run
    const next = report(run, { agent: 'Pesquisa', status: 'working' }, 1)
    expect(next.agents[0]).toMatchObject({ step: null, metrics: null })
  })
})

describe('liveRunReport', () => {
  it('monta duração, espera, etapas, caminho crítico e totais', () => {
    const report = liveRunReport(finishedRun())
    expect(liveRunReportSchema.safeParse(report).success).toBe(true)
    expect(report).toMatchObject({
      runId: 'run-1',
      title: 'Revisão do PR',
      status: 'done',
      durationMs: 45000,
      totals: { tokensIn: 1500, tokensOut: 300, toolCalls: 4 },
    })
    expect(
      report.agents.map((agent) => [agent.key, agent.step, agent.durationMs, agent.waitMs]),
    ).toEqual([
      ['orquestrador', null, 44000, 1000],
      ['estilo', 1, 10000, 2000],
      ['dados', 1, 20000, 2000],
      ['juiz', 2, 8000, 3000],
      ['apoio', null, null, null],
    ])
    expect(report.stages).toEqual([
      {
        step: 1,
        startedAt: at(2).now,
        finishedAt: at(22).now,
        durationMs: 20000,
        agents: ['estilo', 'dados'],
      },
      {
        step: 2,
        startedAt: at(25).now,
        finishedAt: at(40).now,
        durationMs: 15000,
        agents: ['juiz'],
      },
      { step: null, startedAt: null, finishedAt: null, durationMs: null, agents: ['apoio'] },
    ])
    expect(report.criticalPath).toEqual({ agents: ['dados', 'juiz'], durationMs: 28000 })
  })

  it('execução em andamento sem métricas', () => {
    const report = liveRunReport(startRun())
    expect(report.durationMs).toBeNull()
    expect(report.totals).toEqual({ tokensIn: null, tokensOut: null, toolCalls: null })
    expect(report.criticalPath).toEqual({ agents: [], durationMs: 0 })
    expect(report.agents.every((agent) => agent.waitMs === null)).toBe(true)
  })
})
