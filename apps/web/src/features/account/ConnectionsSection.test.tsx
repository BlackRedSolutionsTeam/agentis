import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { queryKeys } from '@/shared/api/queryKeys'
import { FALLBACK_CONFIG } from '@/shared/api/configApi'
import { ConnectionsSection } from './ConnectionsSection'

vi.mock('./accountQueries', () => ({
  useAccounts: () => ({ isPending: false, isError: false, data: [] }),
}))

describe('contas ligadas', () => {
  it('Conectar sem chave no .env sai desativado com a dica visível e no title', () => {
    const client = new QueryClient()
    client.setQueryData(queryKeys.config, {
      ...FALLBACK_CONFIG,
      providers: { google: false, github: true },
    })
    render(
      <QueryClientProvider client={client}>
        <ConnectionsSection />
      </QueryClientProvider>,
    )
    const rows = screen.getAllByRole('listitem')
    const google = within(rows[0] as HTMLElement)
    const button = google.getByRole('button', { name: 'Conectar' })
    expect(button).toHaveProperty('disabled', true)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(button.parentElement?.getAttribute('title')).toBe('Ative com GOOGLE_CLIENT_ID no .env')
    expect(google.getByText(/Ative com GOOGLE_CLIENT_ID no \.env/)).toBeTruthy()
    const github = within(rows[1] as HTMLElement).getByRole('button', { name: 'Conectar' })
    expect(github).toHaveProperty('disabled', false)
  })
})
