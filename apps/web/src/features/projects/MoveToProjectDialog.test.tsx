import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { ProjectList, WorkflowSummary } from '@/shared/api/contract'
import { queryKeys } from '@/shared/api/queryKeys'
import { WORKFLOW_LIST_KEY } from '@/shared/api/workflowCache'
import { MoveToProjectDialog } from './MoveToProjectDialog'

const A = 'aaaaaaaa-0000-7000-8000-000000000001'
const B = 'bbbbbbbb-0000-7000-8000-000000000002'

const PROJECTS: ProjectList = {
  items: [
    {
      id: A,
      name: 'Acme',
      color: 'cyan',
      position: 1,
      workflowCount: 1,
      createdAt: '2026-12-01T12:00:00.000Z',
      updatedAt: '2026-12-01T12:00:00.000Z',
    },
    {
      id: B,
      name: 'Beta Ação',
      color: 'purple',
      position: 2,
      workflowCount: 0,
      createdAt: '2026-12-01T12:00:00.000Z',
      updatedAt: '2026-12-01T12:00:00.000Z',
    },
  ],
  unassignedCount: 0,
}

const WORKFLOW: WorkflowSummary = {
  id: 'w1',
  name: 'Fluxo',
  description: '',
  agentCount: 0,
  skillCount: 0,
  linkCount: 0,
  delegationCount: 0,
  revision: 1,
  createdAt: '2026-12-01T12:00:00.000Z',
  updatedAt: '2026-12-01T12:00:00.000Z',
  lastEditSource: 'web',
  thumbnail: null,
  projectId: A,
  community: null,
}

function renderDialog() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  client.setQueryData(queryKeys.projects, PROJECTS)
  client.setQueryData(WORKFLOW_LIST_KEY, [WORKFLOW])
  const onChoose = vi.fn()
  const onCreate = vi.fn()
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="always">
        <MoveToProjectDialog
          ids={['w1']}
          onClose={onClose}
          onChoose={onChoose}
          onCreate={onCreate}
        />
      </MotionConfig>
    </QueryClientProvider>,
  )
  const input = screen.getByRole('combobox', { name: 'Buscar projeto' })
  return { input, onChoose, onCreate, onClose }
}

function activeOption(input: HTMLElement): string | null {
  const id = input.getAttribute('aria-activedescendant')
  return id === null ? null : (document.getElementById(id)?.textContent ?? null)
}

describe('MoveToProjectDialog pelo teclado', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('a busca começa com o foco e as setas andam pela lista', () => {
    const { input, onChoose } = renderDialog()
    expect(document.activeElement).toBe(input)
    expect(activeOption(input)).toContain('Sem projeto')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(activeOption(input)).toContain('Acme')
    expect(activeOption(input)).toContain('atual')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(activeOption(input)).toContain('Beta Ação')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChoose).toHaveBeenCalledWith(B)
  })

  it('a busca ignora acentos e Enter escolhe o primeiro resultado', () => {
    const { input, onChoose } = renderDialog()
    fireEvent.change(input, { target: { value: 'acao' } })
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      expect.stringContaining('Beta Ação'),
      expect.stringContaining('Novo projeto «acao»'),
    ])
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChoose).toHaveBeenCalledWith(B)
  })

  it('escolher o projeto atual só fecha', () => {
    const { input, onChoose, onClose } = renderDialog()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChoose).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('End leva a "Novo projeto…" e Enter pede para criar com o texto da busca', () => {
    const { input, onCreate } = renderDialog()
    fireEvent.change(input, { target: { value: 'Cliente Novo' } })
    fireEvent.keyDown(input, { key: 'End' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCreate).toHaveBeenCalledWith('Cliente Novo')
  })

  it('ArrowUp no topo volta ao fim da lista', () => {
    const { input } = renderDialog()
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(activeOption(input)).toContain('Novo projeto…')
  })
})
