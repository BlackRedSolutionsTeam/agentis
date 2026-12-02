import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Original from '@/shared/api/communityApi'
import type {
  CommunityListing,
  CommunityListingDetail,
  CommunityStarResult,
  ProjectList,
  WorkflowSummary,
} from '@/shared/api/contract'
import { ApiError } from '@/shared/api/http'
import { queryKeys } from '@/shared/api/queryKeys'
import { useToastStore } from '@/shared/ui/toastStore'
import { CommunityPage } from './CommunityPage'
import { ListingPage } from './ListingPage'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  star: vi.fn(),
  unstar: vi.fn(),
  importListing: vi.fn(),
}))

vi.mock('@/shared/api/communityApi', async (importOriginal) => ({
  ...(await importOriginal<typeof Original>()),
  communityApi: api,
}))

const PROJECTS: ProjectList = {
  items: [
    {
      id: 'aaaaaaaa-0000-7000-8000-000000000001',
      name: 'Acme',
      color: 'cyan',
      position: 1,
      workflowCount: 0,
      createdAt: '2026-12-01T12:00:00.000Z',
      updatedAt: '2026-12-01T12:00:00.000Z',
    },
  ],
  unassignedCount: 0,
}

function listing(id: string, patch: Partial<CommunityListing> = {}): CommunityListing {
  return {
    id,
    name: `Time ${id}`,
    description: 'Revisa código',
    author: { name: 'Ana' },
    starCount: 2,
    copyCount: 1,
    agentCount: 3,
    skillCount: 1,
    thumbnail: null,
    sharedAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    starredByMe: false,
    mine: false,
    myCopyId: null,
    ...patch,
  }
}

function page(items: CommunityListing[]) {
  return { items, total: items.length, limit: 48, offset: 0 }
}

function copySummary(id: string): WorkflowSummary {
  return {
    id,
    name: 'Time l1',
    description: '',
    agentCount: 3,
    skillCount: 1,
    linkCount: 0,
    delegationCount: 0,
    revision: 1,
    createdAt: '2026-12-02T12:00:00.000Z',
    updatedAt: '2026-12-02T12:00:00.000Z',
    lastEditSource: 'import',
    thumbnail: null,
    projectId: null,
    community: { kind: 'copy', listingId: 'l1', following: true },
  }
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(queryKeys.projects, PROJECTS)
  const router = createMemoryRouter(
    [
      { path: '/app/comunidade', Component: CommunityPage },
      { path: '/app/comunidade/:listingId', Component: ListingPage },
      { path: '/app/w/:id', element: <p>editor aberto</p> },
    ],
    { initialEntries: [path] },
  )
  render(
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="always">
        <RouterProvider router={router} />
      </MotionConfig>
    </QueryClientProvider>,
  )
  return { client, router }
}

function card(name: string): HTMLElement {
  const link = screen.getByRole('link', { name: `Ver ${name}` })
  const article = link.closest('article')
  if (article === null) throw new Error('cartão')
  return article
}

describe('página Comunidade', () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset())
    useToastStore.setState({ toasts: [], announcement: '' })
  })

  it('lista as listagens com autor, estrelas, cópias e a ação certa', async () => {
    api.list.mockResolvedValue(
      page([
        listing('l1'),
        listing('l2', { mine: true }),
        listing('l3', { myCopyId: 'w9', copyCount: 4 }),
      ]),
    )
    renderAt('/app/comunidade')
    await screen.findByText('Time l1')
    expect(api.list).toHaveBeenCalledWith({ q: '', sort: 'stars', limit: 48, offset: 0 })
    expect(screen.getByText('3 workflows')).toBeTruthy()
    const first = card('Time l1')
    expect(within(first).getByText('por Ana')).toBeTruthy()
    expect(within(first).getByText('1 cópia')).toBeTruthy()
    expect(within(first).getByRole('button', { name: 'Importar Time l1' })).toBeTruthy()
    expect(within(card('Time l2')).getByText('Seu workflow')).toBeTruthy()
    expect(
      within(card('Time l2')).getByRole('button', { name: '2 estrelas em Time l2' }),
    ).toHaveProperty('disabled', true)
    expect(within(card('Time l3')).getByRole('button', { name: 'Abrir sua cópia' })).toBeTruthy()
    expect(within(card('Time l3')).getByText('4 cópias')).toBeTruthy()
  })

  it('troca a ordem para Recentes', async () => {
    api.list.mockResolvedValue(page([listing('l1')]))
    renderAt('/app/comunidade')
    await screen.findByText('Time l1')
    fireEvent.click(screen.getByRole('radio', { name: 'Recentes' }))
    await waitFor(() => {
      expect(api.list).toHaveBeenLastCalledWith({ q: '', sort: 'recent', limit: 48, offset: 0 })
    })
  })

  it('mostra o vazio quando ninguém compartilhou ainda', async () => {
    api.list.mockResolvedValue(page([]))
    renderAt('/app/comunidade')
    expect(await screen.findByText('Ainda não há workflows na comunidade.')).toBeTruthy()
  })

  it('a estrela muda na hora e confirma com o servidor', async () => {
    api.list.mockResolvedValue(page([listing('l1')]))
    const pending = deferred<CommunityStarResult>()
    api.star.mockReturnValueOnce(pending.promise)
    renderAt('/app/comunidade')
    await screen.findByText('Time l1')
    fireEvent.click(screen.getByRole('button', { name: 'Dar estrela em Time l1' }))
    const starred = await screen.findByRole('button', { name: 'Tirar estrela de Time l1' })
    expect(starred.getAttribute('aria-pressed')).toBe('true')
    expect(within(starred).getByText('3')).toBeTruthy()
    expect(api.star).toHaveBeenCalledWith('l1')
    await act(async () => {
      pending.resolve({ starred: true, starCount: 7 })
      await pending.promise
    })
    await waitFor(() => {
      expect(
        within(screen.getByRole('button', { name: 'Tirar estrela de Time l1' })).getByText('7'),
      ).toBeTruthy()
    })
  })

  it('a estrela volta atrás quando o servidor recusa', async () => {
    api.list.mockResolvedValue(page([listing('l1', { starredByMe: true, starCount: 5 })]))
    api.unstar.mockRejectedValueOnce(
      new ApiError({ status: 404, code: 'not_found', message: 'Não encontrado.' }),
    )
    renderAt('/app/comunidade')
    await screen.findByText('Time l1')
    fireEvent.click(screen.getByRole('button', { name: 'Tirar estrela de Time l1' }))
    const back = await screen.findByRole('button', { name: 'Tirar estrela de Time l1' })
    await waitFor(() => {
      expect(within(back).getByText('5')).toBeTruthy()
    })
    expect(useToastStore.getState().toasts.at(-1)?.kind).toBe('error')
  })

  it('importa escolhendo o projeto e o cartão passa a abrir a cópia', async () => {
    api.list.mockResolvedValue(page([listing('l1')]))
    api.importListing.mockResolvedValueOnce(copySummary('w1'))
    const { router } = renderAt('/app/comunidade')
    await screen.findByText('Time l1')
    fireEvent.click(screen.getByRole('button', { name: 'Importar Time l1' }))
    const dialog = await screen.findByRole('dialog', { name: 'Importar «Time l1»' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Projeto de destino: Sem projeto' }))
    fireEvent.click(await within(dialog).findByRole('option', { name: /Acme/ }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Importar' }))
    await waitFor(() => {
      expect(api.importListing).toHaveBeenCalledWith('l1', 'aaaaaaaa-0000-7000-8000-000000000001')
    })
    const open = await within(card('Time l1')).findByRole('button', { name: 'Abrir sua cópia' })
    expect(within(card('Time l1')).getByText('2 cópias')).toBeTruthy()
    expect(useToastStore.getState().toasts.at(-1)?.message).toBe('Importado como «Time l1»')
    fireEvent.click(open)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app/w/w1')
    })
  })

  it('importar de novo oferece abrir a cópia que já existe', async () => {
    api.list.mockResolvedValue(page([listing('l1')]))
    api.importListing.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'already_imported',
        message: 'Você já tem uma cópia deste workflow.',
        workflowId: 'w7',
      }),
    )
    renderAt('/app/comunidade')
    await screen.findByText('Time l1')
    fireEvent.click(screen.getByRole('button', { name: 'Importar Time l1' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Importar' }))
    await within(card('Time l1')).findByRole('button', { name: 'Abrir sua cópia' })
    expect(useToastStore.getState().toasts.at(-1)?.action?.label).toBe('Abrir sua cópia')
  })
})

describe('página da listagem', () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset())
  })

  it('mostra agentes, skills e o link', async () => {
    const detail: CommunityListingDetail = {
      ...listing('l1'),
      agents: [
        { name: 'Líder', description: 'Coordena', role: 'orchestrator' },
        { name: 'Revisor', description: 'Revisa', role: 'subagent' },
      ],
      skills: [{ name: 'checklist', description: 'Lista de revisão' }],
      delegationCount: 1,
    }
    api.get.mockResolvedValueOnce(detail)
    renderAt('/app/comunidade/l1')
    expect(await screen.findByRole('heading', { name: 'Time l1' })).toBeTruthy()
    expect(screen.getByText('Líder')).toBeTruthy()
    expect(screen.getByText('Revisor')).toBeTruthy()
    expect(screen.getByText('checklist')).toBeTruthy()
    expect(screen.getByRole('button', { name: /Copiar link/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Importar Time l1' })).toBeTruthy()
  })

  it('avisa quando a listagem não está disponível', async () => {
    api.get.mockRejectedValueOnce(
      new ApiError({ status: 404, code: 'not_found', message: 'Não encontrado.' }),
    )
    renderAt('/app/comunidade/sumiu')
    expect(await screen.findByText('Este workflow não está disponível na comunidade.')).toBeTruthy()
  })
})
