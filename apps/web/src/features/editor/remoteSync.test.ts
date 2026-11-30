import { describe, expect, it } from 'vitest'
import { addAgent, createWorkspace, removeAgent, updateAgent, type Workspace } from '@agentis/core'
import { createTestContext } from '@agentis/core/testing'
import {
  AI_CONNECTED_MS,
  AI_EDITING_MS,
  aiPresenceAt,
  decideRemoteAction,
  describeDiff,
  diffWorkspaces,
  remoteActorLabel,
} from './remoteSync'

const ctx = createTestContext()

function empty(): Workspace {
  const created = createWorkspace('Base', ctx)
  if (!created.ok) throw new Error('falha ao criar')
  return created.value
}

function withAgent(ws: Workspace, name: string): { ws: Workspace; id: string } {
  const added = addAgent(ws, { name, description: 'd', instructions: 'i' }, ctx)
  if (!added.ok) throw new Error('falha ao adicionar')
  return { ws: added.value.workspace, id: added.value.item.id }
}

describe('decideRemoteAction', () => {
  const base = { ownClientId: 'aba-1', knownRevision: 4 }

  it('ignora o evento da própria aba', () => {
    expect(
      decideRemoteAction({
        ...base,
        event: { revision: 5, clientId: 'aba-1' },
        saveStatus: 'idle',
      }),
    ).toBe('ignore')
  })

  it('ignora revisão que já é conhecida', () => {
    expect(decideRemoteAction({ ...base, event: { revision: 4 }, saveStatus: 'saved' })).toBe(
      'ignore',
    )
    expect(decideRemoteAction({ ...base, event: { revision: 3 }, saveStatus: 'saved' })).toBe(
      'ignore',
    )
  })

  it('aplica sozinho quando não há edição local pendente', () => {
    expect(decideRemoteAction({ ...base, event: { revision: 5 }, saveStatus: 'idle' })).toBe(
      'apply',
    )
    expect(decideRemoteAction({ ...base, event: { revision: 5 }, saveStatus: 'saved' })).toBe(
      'apply',
    )
  })

  it.each(['pending', 'saving', 'error', 'conflict'] as const)(
    'pergunta ao usuário com o autosave em %s',
    (saveStatus) => {
      expect(decideRemoteAction({ ...base, event: { revision: 5 }, saveStatus })).toBe('ask')
    },
  )
})

describe('diffWorkspaces', () => {
  it('detecta nós novos e removidos', () => {
    const one = withAgent(empty(), 'Um')
    const two = withAgent(one.ws, 'Dois')
    expect(diffWorkspaces(one.ws, two.ws)).toMatchObject({
      addedNodeIds: [two.id],
      removedNodeIds: [],
      total: 1,
    })
    const removed = removeAgent(two.ws, two.id, ctx)
    if (!removed.ok) throw new Error('falha ao remover')
    expect(diffWorkspaces(two.ws, removed.value)).toMatchObject({
      removedNodeIds: [two.id],
      total: 1,
    })
  })

  it('detecta item alterado pelo updatedAt', () => {
    const one = withAgent(empty(), 'Um')
    const later = createTestContext(Date.UTC(2026, 10, 30, 13, 0, 0))
    const changed = updateAgent(one.ws, one.id, { description: 'novo' }, later)
    if (!changed.ok) throw new Error('falha ao atualizar')
    expect(diffWorkspaces(one.ws, changed.value).changedNodeIds).toEqual([one.id])
  })

  it('sem mudanças devolve total zero', () => {
    const ws = withAgent(empty(), 'Um').ws
    expect(diffWorkspaces(ws, ws).total).toBe(0)
  })
})

describe('describeDiff', () => {
  it('resume em português com singular e plural', () => {
    expect(
      describeDiff({
        addedNodeIds: ['a'],
        removedNodeIds: [],
        changedNodeIds: ['b', 'c'],
        addedLinkIds: [],
        removedLinkIds: ['l'],
        total: 4,
      }),
    ).toBe('1 item novo, 2 itens alterados, 1 ligação removida')
  })

  it('avisa quando não há diferença', () => {
    expect(
      describeDiff({
        addedNodeIds: [],
        removedNodeIds: [],
        changedNodeIds: [],
        addedLinkIds: [],
        removedLinkIds: [],
        total: 0,
      }),
    ).toBe('Sem diferenças no conteúdo')
  })
})

describe('presença da IA', () => {
  it('passa de editando para conectada e some', () => {
    expect(aiPresenceAt(null, 1000)).toBe('hidden')
    expect(aiPresenceAt(1000, 1000 + AI_EDITING_MS - 1)).toBe('editing')
    expect(aiPresenceAt(1000, 1000 + AI_EDITING_MS)).toBe('connected')
    expect(aiPresenceAt(1000, 1000 + AI_CONNECTED_MS)).toBe('hidden')
  })

  it('nomeia quem alterou', () => {
    expect(remoteActorLabel('mcp', 'Claude Code')).toBe('a IA (Claude Code)')
    expect(remoteActorLabel('mcp')).toBe('a IA')
    expect(remoteActorLabel('web')).toBe('outra aba')
  })
})
