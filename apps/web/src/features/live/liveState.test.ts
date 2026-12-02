import { describe, expect, it } from 'vitest'
import {
  liveRunHeadSchema,
  type LiveAgent,
  type LiveEntry,
  type LiveRun,
} from '@/shared/api/contract'
import { formatElapsed, liveReducer, pickRun, speakerOf } from './liveState'
import { STAGE_H, STAGE_W, stageLayout } from './stageLayout'

function agent(key: string, status: LiveAgent['status'] = 'idle'): LiveAgent {
  return {
    key,
    name: key.toUpperCase(),
    color: 'cyan',
    icon: 'bot',
    role: 'agent',
    status,
    task: '',
    progress: null,
    startedAt: null,
    updatedAt: null,
    finishedAt: null,
  }
}

function entry(id: string, over: Partial<LiveEntry> = {}): LiveEntry {
  return {
    id,
    at: '2026-12-02T12:00:00.000Z',
    kind: 'note',
    agent: null,
    status: null,
    text: id,
    ...over,
  }
}

function run(id: string, startedAt: string, over: Partial<LiveRun> = {}): LiveRun {
  return {
    id,
    title: id,
    goal: '',
    workflowId: null,
    clientName: 'Claude Code',
    demo: false,
    status: 'running',
    summary: '',
    startedAt,
    updatedAt: startedAt,
    finishedAt: null,
    agents: [],
    edges: [],
    entries: [],
    ...over,
  }
}

describe('estado da sala ao vivo', () => {
  it('ordena pela mais nova, troca o cabeçalho sem perder entradas e ignora entrada repetida', () => {
    let runs = liveReducer([], {
      type: 'snapshot',
      runs: [run('a', '2026-12-02T10:00:00Z'), run('b', '2026-12-02T11:00:00Z')],
    })
    expect(runs.map((item) => item.id)).toEqual(['b', 'a'])
    runs = liveReducer(runs, { type: 'entry', runId: 'a', entry: entry('e1') })
    runs = liveReducer(runs, { type: 'entry', runId: 'a', entry: entry('e1') })
    const head = liveRunHeadSchema.parse(run('a', '2026-12-02T10:00:00Z', { status: 'done' }))
    runs = liveReducer(runs, { type: 'run', run: head })
    expect(runs.find((item) => item.id === 'a')).toMatchObject({ status: 'done' })
    expect(runs.find((item) => item.id === 'a')?.entries).toHaveLength(1)
    runs = liveReducer(runs, { type: 'removed', runIds: ['b'] })
    expect(runs.map((item) => item.id)).toEqual(['a'])
  })

  it('escolhe a selecionada, senão a em andamento mais nova', () => {
    const runs = [
      run('nova', '2026-12-02T12:00:00Z', { status: 'done' }),
      run('ativa', '2026-12-02T11:00:00Z'),
    ]
    expect(pickRun(runs, null)?.id).toBe('ativa')
    expect(pickRun(runs, 'nova')?.id).toBe('nova')
    expect(pickRun([], null)).toBeUndefined()
  })

  it('quem fala é o último agente com texto que ainda trabalha', () => {
    const base = run('a', '2026-12-02T10:00:00Z', {
      agents: [agent('dev', 'working'), agent('qa', 'done')],
      entries: [entry('1', { kind: 'agent', agent: 'dev', text: 'codando' })],
    })
    expect(speakerOf(base)).toBe('dev')
    const later = {
      ...base,
      entries: [...base.entries, entry('2', { kind: 'agent', agent: 'qa', text: 'ok' })],
    }
    expect(speakerOf(later)).toBeNull()
  })

  it('formata o tempo decorrido', () => {
    const start = '2026-12-02T10:00:00Z'
    expect(formatElapsed(start, Date.parse('2026-12-02T10:01:05Z'))).toBe('01:05')
    expect(formatElapsed(start, Date.parse('2026-12-02T12:00:09Z'))).toBe('2:00:09')
  })

  it('põe o único orquestrador no centro e os demais no anel', () => {
    const layout = stageLayout(
      [agent('lider'), agent('dev'), agent('qa')],
      [
        { from: 'lider', to: 'dev' },
        { from: 'lider', to: 'qa' },
      ],
    )
    expect(layout.core).toBeNull()
    expect(layout.nodes.get('lider')).toEqual({ x: STAGE_W / 2, y: STAGE_H / 2 })
    expect(layout.links).toHaveLength(2)
  })

  it('sem orquestrador único, a IA fica no centro ligada às raízes', () => {
    const layout = stageLayout([agent('a'), agent('b')], [])
    expect(layout.core).not.toBeNull()
    expect(layout.links.every((link) => link.fromCore)).toBe(true)
    expect(layout.nodes.size).toBe(2)
  })
})
