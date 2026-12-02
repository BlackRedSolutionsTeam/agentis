import { describe, expect, it, vi } from 'vitest'
import { createWorkspace, type Workspace } from '@agentis/core'
import { createTestContext } from '@agentis/core/testing'
import { ApiError } from '@/shared/api/http'
import { RevisionConflictError } from '@/shared/api/workflowsApi'
import {
  createWorkflowSync,
  isConflictError,
  isPermanentSaveError,
  isRemoteWorkspace,
  markRemoteWorkspace,
} from './workflowSync'

function workspace(): Workspace {
  const created = createWorkspace('Fluxo', createTestContext())
  if (!created.ok) throw new Error('falha ao criar')
  return created.value
}

describe('isPermanentSaveError', () => {
  const api = (status: number) =>
    new ApiError({ status, code: status >= 500 ? 'internal' : 'not_found', message: 'x' })

  it('4xx é permanente, exceto 408 e 429', () => {
    expect(isPermanentSaveError(api(404))).toBe(true)
    expect(isPermanentSaveError(api(413))).toBe(true)
    expect(isPermanentSaveError(api(422))).toBe(true)
    expect(isPermanentSaveError(api(401))).toBe(true)
    expect(isPermanentSaveError(api(408))).toBe(false)
    expect(isPermanentSaveError(api(429))).toBe(false)
  })

  it('5xx, rede e erros desconhecidos continuam transitórios', () => {
    expect(isPermanentSaveError(api(503))).toBe(false)
    expect(isPermanentSaveError(api(0))).toBe(false)
    expect(isPermanentSaveError(new Error('boom'))).toBe(false)
  })
})

describe('createWorkflowSync', () => {
  it('envia a revisão conhecida e guarda a nova', async () => {
    const save = vi.fn(() => Promise.resolve({ revision: 4, updatedAt: 'x' }))
    const ws = workspace()
    const sync = createWorkflowSync({ save }, ws.id, 3)
    await sync.save(ws)
    expect(save).toHaveBeenCalledWith(ws.id, 3, ws, false)
    expect(sync.revision()).toBe(4)
  })

  it('entrega o resumo devolvido pelo servidor a quem quer atualizar o painel', async () => {
    const summary = {
      id: 'w',
      name: 'Novo nome',
      description: '',
      agentCount: 2,
      skillCount: 1,
      linkCount: 1,
      delegationCount: 0,
      revision: 4,
      createdAt: 'a',
      updatedAt: 'b',
      lastEditSource: 'web' as const,
      thumbnail: null,
      projectId: null,
      community: null,
    }
    const save = vi.fn(() => Promise.resolve({ revision: 4, updatedAt: 'x', summary }))
    const onSaved = vi.fn()
    const ws = workspace()
    await createWorkflowSync({ save }, ws.id, 3, onSaved).save(ws)
    expect(onSaved).toHaveBeenCalledWith(summary)
  })

  it('não altera a revisão quando a gravação falha', async () => {
    const save = vi.fn(() => Promise.reject(new RevisionConflictError(null)))
    const ws = workspace()
    const sync = createWorkflowSync({ save }, ws.id, 3)
    await expect(sync.save(ws)).rejects.toBeInstanceOf(RevisionConflictError)
    expect(sync.revision()).toBe(3)
  })

  it('adopt só avança a revisão', () => {
    const sync = createWorkflowSync({ save: vi.fn() }, 'w', 5)
    sync.adopt(3)
    expect(sync.revision()).toBe(5)
    sync.adopt(8)
    expect(sync.revision()).toBe(8)
  })

  it('ignora documento de outro workflow', async () => {
    const save = vi.fn()
    const sync = createWorkflowSync({ save }, 'outro', 1)
    await sync.save(workspace())
    expect(save).not.toHaveBeenCalled()
  })

  it('repassa keepalive no flush da saída da página', async () => {
    const save = vi.fn(() => Promise.resolve({ revision: 2, updatedAt: 'x' }))
    const ws = workspace()
    await createWorkflowSync({ save }, ws.id, 1).save(ws, true)
    expect(save).toHaveBeenCalledWith(ws.id, 1, ws, true)
  })
})

describe('marcação de documento remoto', () => {
  it('reconhece só o objeto marcado', () => {
    const ws = workspace()
    expect(isRemoteWorkspace(ws)).toBe(false)
    expect(isRemoteWorkspace(markRemoteWorkspace(ws))).toBe(true)
    expect(isRemoteWorkspace({ ...ws })).toBe(false)
  })

  it('isConflictError reconhece o erro de revisão', () => {
    expect(isConflictError(new RevisionConflictError(null))).toBe(true)
    expect(isConflictError(new Error('x'))).toBe(false)
  })
})
