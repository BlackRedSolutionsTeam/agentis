import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Original from '@/shared/api/communityApi'
import type { CommunityRef, CommunityStatus, WorkflowSummary } from '@/shared/api/contract'
import { ApiError } from '@/shared/api/http'
import { WORKFLOW_LIST_KEY } from '@/shared/api/workflowCache'
import { ShareDialog } from './ShareDialog'

const api = vi.hoisted(() => ({
  status: vi.fn(),
  setShared: vi.fn(),
}))

vi.mock('@/shared/api/communityApi', async (importOriginal) => ({
  ...(await importOriginal<typeof Original>()),
  communityApi: api,
}))

const LISTING = 'bbbbbbbb-0000-7000-8000-000000000002'

function workflow(agentCount: number, community: CommunityRef | null): WorkflowSummary {
  return {
    id: 'w1',
    name: 'Revisores',
    description: '',
    agentCount,
    skillCount: 0,
    linkCount: 0,
    delegationCount: 0,
    revision: 1,
    createdAt: '2026-12-02T12:00:00.000Z',
    updatedAt: '2026-12-02T12:00:00.000Z',
    lastEditSource: 'web',
    thumbnail: null,
    projectId: null,
    community,
  }
}

function status(shared: boolean): CommunityStatus {
  return {
    listingId: LISTING,
    shared,
    starCount: 4,
    copyCount: 1,
    sharedAt: '2026-12-02T12:00:00.000Z',
  }
}

function renderDialog(summary: WorkflowSummary) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(WORKFLOW_LIST_KEY, [summary])
  render(
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="always">
        <ShareDialog workflowId="w1" onClose={vi.fn()} />
      </MotionConfig>
    </QueryClientProvider>,
  )
  return { client }
}

describe('diálogo Compartilhar na comunidade', () => {
  beforeEach(() => {
    api.status.mockReset()
    api.setShared.mockReset()
  })

  it('liga o compartilhamento e mostra o link, as estrelas e as cópias', async () => {
    api.status.mockResolvedValueOnce(null)
    api.setShared.mockResolvedValueOnce(status(true))
    const { client } = renderDialog(workflow(2, null))
    expect(screen.getByText(/fica visível para qualquer pessoa com conta/)).toBeTruthy()
    const toggle = await screen.findByRole('switch', { name: 'Compartilhar na comunidade' })
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(toggle)
    await waitFor(() => {
      expect(api.setShared).toHaveBeenCalledWith('w1', true)
    })
    const link = await screen.findByLabelText('Link')
    expect((link as HTMLInputElement).value).toBe(
      `${window.location.origin}/app/comunidade/${LISTING}`,
    )
    expect(screen.getByRole('button', { name: /Copiar/ })).toBeTruthy()
    expect(screen.getByText('4 estrelas')).toBeTruthy()
    expect(screen.getByText('1 cópia')).toBeTruthy()
    expect(
      screen
        .getByRole('switch', { name: 'Compartilhar na comunidade' })
        .getAttribute('aria-checked'),
    ).toBe('true')
    expect(client.getQueryData<WorkflowSummary[]>(WORKFLOW_LIST_KEY)?.[0]?.community).toEqual({
      kind: 'source',
      listingId: LISTING,
      shared: true,
    })
  })

  it('desligar avisa que as cópias ficam congeladas', async () => {
    api.status.mockResolvedValueOnce(status(true))
    api.setShared.mockResolvedValueOnce(status(false))
    renderDialog(workflow(2, { kind: 'source', listingId: LISTING, shared: true }))
    const toggle = await screen.findByRole('switch', { name: 'Compartilhar na comunidade' })
    await waitFor(() => {
      expect(toggle.getAttribute('aria-checked')).toBe('true')
    })
    fireEvent.click(toggle)
    expect(await screen.findByText(/Fora da comunidade/)).toBeTruthy()
    expect(api.setShared).toHaveBeenCalledWith('w1', false)
  })

  it('cópia vinculada não compartilha e diz por quê', async () => {
    renderDialog(workflow(2, { kind: 'copy', listingId: LISTING, following: true }))
    const toggle = await screen.findByRole('switch', { name: 'Compartilhar na comunidade' })
    expect(toggle).toHaveProperty('disabled', true)
    expect(screen.getByText(/Esta é uma cópia da comunidade/)).toBeTruthy()
    expect(api.status).not.toHaveBeenCalled()
  })

  it('workflow sem agente não compartilha e diz por quê', async () => {
    api.status.mockResolvedValueOnce(null)
    renderDialog(workflow(0, null))
    const toggle = await screen.findByRole('switch', { name: 'Compartilhar na comunidade' })
    expect(toggle).toHaveProperty('disabled', true)
    expect(screen.getByText('Adicione pelo menos um agente antes de compartilhar.')).toBeTruthy()
  })

  it('mostra o erro do servidor', async () => {
    api.status.mockResolvedValueOnce(null)
    api.setShared.mockRejectedValueOnce(
      new ApiError({
        status: 422,
        code: 'listing_empty',
        message: 'Adicione pelo menos um agente antes de compartilhar.',
      }),
    )
    renderDialog(workflow(1, null))
    fireEvent.click(await screen.findByRole('switch', { name: 'Compartilhar na comunidade' }))
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Adicione pelo menos um agente antes de compartilhar.',
    )
  })
})
