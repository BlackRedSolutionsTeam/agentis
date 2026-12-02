import { describe, expect, it } from 'vitest'
import type { LiveRun } from '../contract/live'
import { liveRunSchema } from '../contract/live'
import { buildTeam } from '../teamFixture'
import {
  LIVE_LIMITS,
  applyLiveReport,
  applyLiveReports,
  finishLiveRun,
  suggestLiveAgent,
  unfinishedLiveAgents,
  liveRunProgress,
  liveTeamOf,
  startLiveRun,
  type LiveReport,
} from './liveRun'

let counter = 0
function stamp(now = '2026-12-02T12:00:00.000Z') {
  counter += 1
  return { entryId: `e${counter}`, now }
}

function teamRun(): LiveRun {
  const { ws } = buildTeam(
    ['Líder', 'Dev', 'Revisor'],
    [
      [0, 1],
      [0, 2],
    ],
  )
  return startLiveRun(
    {
      id: 'r1',
      title: 'Nova tela',
      goal: 'Criar a tela de login',
      workflowId: ws.id,
      clientName: 'Claude Code',
      demo: false,
      team: liveTeamOf(ws),
    },
    stamp(),
  ).run
}

function freeRun(): LiveRun {
  return startLiveRun(
    {
      id: 'r2',
      title: '  ',
      goal: '',
      workflowId: null,
      clientName: 'Claude Code',
      demo: false,
      team: null,
    },
    stamp(),
  ).run
}

function report(run: LiveRun, input: LiveReport): LiveRun {
  const result = applyLiveReport(run, input, stamp())
  if (!result.ok) throw new Error(result.error.message)
  return result.value.run
}

describe('sala ao vivo', () => {
  it('monta o time com slugs, papéis e delegações do workflow', () => {
    const run = teamRun()
    expect(liveRunSchema.safeParse(run).success).toBe(true)
    expect(run.agents.map((agent) => [agent.key, agent.role, agent.status])).toEqual([
      ['lider', 'orchestrator', 'idle'],
      ['dev', 'subagent', 'idle'],
      ['revisor', 'subagent', 'idle'],
    ])
    expect(run.edges).toEqual([
      { from: 'lider', to: 'dev' },
      { from: 'lider', to: 'revisor' },
    ])
    expect(run.entries[0]).toMatchObject({ kind: 'run_started', text: 'Criar a tela de login' })
  })

  it('acha o agente pelo slug ou pelo nome, sem acento e sem caixa', () => {
    let run = teamRun()
    run = report(run, { agent: 'LIDER', task: 'Planejando' })
    run = report(run, { agent: 'Revisor', status: 'waiting', progress: 140 })
    expect(run.agents[0]).toMatchObject({ status: 'working', task: 'Planejando' })
    expect(run.agents[2]).toMatchObject({ status: 'waiting', progress: 100 })
  })

  it('recusa agente fora do time e devolve os candidatos', () => {
    const result = applyLiveReport(teamRun(), { agent: 'designer' }, stamp())
    expect(result.ok).toBe(false)
    if (!result.ok && result.error.code === 'unknown_agent') {
      expect(result.error.candidates).toEqual(['lider', 'dev', 'revisor'])
    }
  })

  it('relata vários agentes de uma vez, uma entrada por agente', () => {
    const result = applyLiveReports(
      teamRun(),
      [
        { agent: 'dev', status: 'done', task: 'Tela pronta' },
        { agent: 'revisor', status: 'working', task: 'Revisando' },
        { note: 'Rodada 1 concluída' },
      ],
      stamp,
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.run.agents.map((agent) => agent.status)).toEqual([
      'idle',
      'done',
      'working',
    ])
    expect(result.value.entries.map((entry) => [entry.kind, entry.agent])).toEqual([
      ['agent', 'dev'],
      ['agent', 'revisor'],
      ['note', null],
    ])
    expect(unfinishedLiveAgents(result.value.run).map((agent) => agent.key)).toEqual([
      'lider',
      'revisor',
    ])
  })

  it('lote com agente desconhecido não grava nada', () => {
    const result = applyLiveReports(
      teamRun(),
      [{ agent: 'dev', status: 'done' }, { agent: 'designer' }],
      stamp,
    )
    expect(result.ok).toBe(false)
    expect(applyLiveReports(teamRun(), [], stamp).ok).toBe(false)
  })

  it('sugere o agente quando o nome enviado é uma parte dele', () => {
    const { ws } = buildTeam(
      ['Orquestrador', 'Revisor de estilo e nomes', 'Revisor de dados'],
      [
        [0, 1],
        [0, 2],
      ],
    )
    const run = startLiveRun(
      {
        id: 'r3',
        title: 'Revisão',
        goal: '',
        workflowId: ws.id,
        clientName: 'Claude Code',
        demo: false,
        team: liveTeamOf(ws),
      },
      stamp(),
    ).run
    const estilo = run.agents[1]?.key ?? ''
    expect(suggestLiveAgent(run, 'estilo-1')).toBe(estilo)
    expect(suggestLiveAgent(run, 'Estilo parte 2')).toBe(estilo)
    expect(suggestLiveAgent(run, 'revisor')).toBeNull()
    expect(suggestLiveAgent(run, 'csharp-1')).toBeNull()
    const result = applyLiveReport(run, { agent: 'estilo-1', status: 'done' }, stamp())
    expect(!result.ok && result.error.code === 'unknown_agent' && result.error.suggestion).toBe(
      estilo,
    )
  })

  it('sem workflow, cria o agente na hora com cor própria', () => {
    let run = freeRun()
    expect(run.title).toBe('Execução sem título')
    run = report(run, { agent: 'Pesquisa Web', task: 'Lendo a doc' })
    run = report(run, { agent: 'Pesquisa Web', status: 'done' })
    run = report(run, { agent: 'Redator', task: 'Escrevendo' })
    expect(run.agents.map((agent) => agent.key)).toEqual(['pesquisa-web', 'redator'])
    expect(run.agents[0]).toMatchObject({ status: 'done', progress: 100 })
    expect(run.agents[0]?.color).not.toBe(run.agents[1]?.color)
  })

  it('aceita nota solta e recusa relato vazio', () => {
    const run = report(freeRun(), { note: 'Começando pelo banco' })
    expect(run.entries.at(-1)).toMatchObject({ kind: 'note', text: 'Começando pelo banco' })
    expect(applyLiveReport(run, {}, stamp()).ok).toBe(false)
  })

  it('guarda só as últimas entradas', () => {
    let run = freeRun()
    for (let index = 0; index < LIVE_LIMITS.entriesPerRun + 5; index += 1) {
      run = report(run, { note: `passo ${index}` })
    }
    expect(run.entries).toHaveLength(LIVE_LIMITS.entriesPerRun)
    expect(run.entries.at(-1)?.text).toBe(`passo ${LIVE_LIMITS.entriesPerRun + 4}`)
  })

  it('ao concluir, fecha quem estava trabalhando e não aceita mais relatos', () => {
    let run = teamRun()
    run = report(run, { agent: 'dev', progress: 40 })
    expect(liveRunProgress(run)).toBe(13)
    const finished = finishLiveRun(run, { status: 'done', summary: 'Tela pronta' }, stamp())
    expect(finished.ok).toBe(true)
    if (!finished.ok) return
    expect(finished.value.run).toMatchObject({ status: 'done', summary: 'Tela pronta' })
    expect(finished.value.run.agents[1]).toMatchObject({ status: 'done', progress: 100 })
    expect(finished.value.run.agents[0]?.status).toBe('idle')
    expect(liveRunProgress(finished.value.run)).toBe(100)
    expect(applyLiveReport(finished.value.run, { note: 'x' }, stamp()).ok).toBe(false)
  })

  it('cancelada, devolve ao repouso quem estava trabalhando', () => {
    const run = report(teamRun(), { agent: 'dev' })
    const finished = finishLiveRun(run, { status: 'cancelled', summary: '' }, stamp())
    expect(finished.ok && finished.value.run.agents[1]?.status).toBe('idle')
  })
})
