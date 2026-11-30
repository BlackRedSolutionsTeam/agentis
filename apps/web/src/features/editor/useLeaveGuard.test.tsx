import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createMemoryRouter, Link, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SaveStatus } from '@/features/workspace'
import { useConfirmStore } from '@/shared/ui/confirmStore'
import { useLeaveGuard } from './useLeaveGuard'

function Editor({ status, flush }: { status: () => SaveStatus; flush: () => Promise<void> }) {
  useLeaveGuard(true, { saveStatus: status, flush })
  return <Link to="/app">voltar</Link>
}

function mount(status: () => SaveStatus, flush: () => Promise<void> = () => Promise.resolve()) {
  const router = createMemoryRouter(
    [
      { path: '/app/w/1', element: <Editor status={status} flush={flush} /> },
      { path: '/app', element: <p>painel</p> },
    ],
    { initialEntries: ['/app/w/1'] },
  )
  render(<RouterProvider router={router} />)
  return router
}

function clickBack(): void {
  fireEvent.click(screen.getByText('voltar'))
}

describe('guarda de saída do editor', () => {
  beforeEach(() => {
    useConfirmStore.setState({ request: null })
  })

  it('com erro de gravação, voltar pergunta e não desmonta o editor', async () => {
    const router = mount(() => 'error')
    clickBack()
    await waitFor(() => {
      expect(useConfirmStore.getState().request).not.toBeNull()
    })
    expect(router.state.location.pathname).toBe('/app/w/1')
    act(() => {
      useConfirmStore.getState().settle('cancel')
    })
    expect(router.state.location.pathname).toBe('/app/w/1')
  })

  it('com conflito, confirmar o descarte deixa sair', async () => {
    const router = mount(() => 'conflict')
    clickBack()
    await waitFor(() => {
      expect(useConfirmStore.getState().request).not.toBeNull()
    })
    act(() => {
      useConfirmStore.getState().settle('confirm')
    })
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app')
    })
  })

  it('com gravação pendente que dá certo, grava e sai sem perguntar', async () => {
    let status: SaveStatus = 'pending'
    const flush = vi.fn(() => {
      status = 'saved'
      return Promise.resolve()
    })
    const router = mount(() => status, flush)
    clickBack()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app')
    })
    expect(flush).toHaveBeenCalledTimes(1)
    expect(useConfirmStore.getState().request).toBeNull()
  })

  it('sem nada pendente, sai direto', async () => {
    const router = mount(() => 'saved')
    clickBack()
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/app')
    })
    expect(useConfirmStore.getState().request).toBeNull()
  })
})
