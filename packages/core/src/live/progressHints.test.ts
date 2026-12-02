import { describe, expect, it } from 'vitest'
import type { LiveRun } from '../contract/live'
import { applyLiveReports, startLiveRun, type LiveReport } from './liveRun'
import { progressHint } from './progressHints'

let counter = 0
function stamp() {
  counter += 1
  return {
    entryId: `e${counter}`,
    now: new Date(Date.UTC(2026, 11, 2, 12, 0, counter)).toISOString(),
  }
}

function startRun(): LiveRun {
  return startLiveRun(
    {
      id: 'run-1',
      title: 'Revisão',
      goal: '',
      workflowId: null,
      clientName: 'Claude Code',
      demo: false,
      team: {
        agents: [
          { key: 'revisor', name: 'Revisor', color: 'blue', icon: 'search', role: 'subagent' },
          { key: 'juiz', name: 'Juiz', color: 'red', icon: 'bot', role: 'subagent' },
        ],
        edges: [],
      },
    },
    stamp(),
  ).run
}

function apply(run: LiveRun, reports: LiveReport[]): LiveRun {
  const result = applyLiveReports(run, reports, stamp)
  if (!result.ok) throw new Error(result.error.message)
  return result.value.run
}

describe('progressHint', () => {
  it('avisa quando o agente pula do começo direto para done', () => {
    const working = apply(startRun(), [{ agent: 'revisor', status: 'working', progress: 5 }])
    const done = apply(working, [{ agent: 'revisor', status: 'done' }])
    const hint = progressHint(working, done)
    expect(hint).toContain('revisor went from 20% or less straight to the end')
    expect(hint).toContain('get_agent_bundle')
  })

  it('avisa quando o progresso salta de perto de 0 para 90 ou mais', () => {
    const working = apply(startRun(), [{ agent: 'revisor', status: 'working' }])
    const jumped = apply(working, [{ agent: 'revisor', status: 'working', progress: 95 }])
    expect(progressHint(working, jumped)).toContain('revisor went from')
  })

  it('não avisa quando o progresso sobe aos poucos', () => {
    let run = apply(startRun(), [{ agent: 'revisor', status: 'working', progress: 5 }])
    for (const progress of [25, 45, 65, 85]) {
      const next = apply(run, [{ agent: 'revisor', status: 'working', progress }])
      expect(progressHint(run, next)).toBe('')
      run = next
    }
    const done = apply(run, [{ agent: 'revisor', status: 'done' }])
    expect(progressHint(run, done)).toBe('')
  })

  it('avisa quando o agente começa sem progress', () => {
    const before = startRun()
    const after = apply(before, [
      { agent: 'revisor', status: 'working' },
      { agent: 'juiz', status: 'working', progress: 10 },
    ])
    const hint = progressHint(before, after)
    expect(hint).toContain('revisor started without progress')
    expect(hint).not.toContain('juiz')
  })

  it('não avisa agente que não mudou', () => {
    const run = apply(startRun(), [{ agent: 'revisor', status: 'working', progress: 5 }])
    const noted = apply(run, [{ note: 'Etapa 1 em andamento' }])
    expect(progressHint(run, noted)).toBe('')
  })
})
