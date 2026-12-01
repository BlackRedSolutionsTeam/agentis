import { describe, expect, it, vi } from 'vitest'
import { workflowSummarySchema, type WorkflowSummary } from '@/shared/api/contract'
import { fetchAllWorkflows } from './workflowList'

const SUMMARY = {
  id: 'w1',
  name: 'Fluxo',
  description: '',
  agentCount: 1,
  skillCount: 2,
  linkCount: 2,
  delegationCount: 0,
  revision: 3,
  createdAt: '2026-11-30T12:00:00.000Z',
  updatedAt: '2026-11-30T12:00:00.000Z',
  lastEditSource: 'web',
  thumbnail: null,
}

describe('fetchAllWorkflows', () => {
  function page(count: number): WorkflowSummary[] {
    return Array.from({ length: count }, (_, index) =>
      workflowSummarySchema.parse({ ...SUMMARY, id: `w${index}` }),
    )
  }

  it('busca todas as páginas até completar o total', async () => {
    const list = vi.fn((params?: { offset?: number }) => {
      const offset = params?.offset ?? 0
      return Promise.resolve({
        items: page(offset === 0 ? 100 : 50),
        total: 150,
        limit: 100,
        offset,
      })
    })
    const all = await fetchAllWorkflows({ list })
    expect(all).toHaveLength(150)
    expect(list).toHaveBeenCalledTimes(2)
    expect(list).toHaveBeenLastCalledWith({ limit: 100, offset: 100 })
  })

  it('para quando uma página vem vazia', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce({ items: page(2), total: 10, limit: 100, offset: 0 })
      .mockResolvedValueOnce({ items: [], total: 10, limit: 100, offset: 2 })
    expect(await fetchAllWorkflows({ list })).toHaveLength(2)
  })
})
