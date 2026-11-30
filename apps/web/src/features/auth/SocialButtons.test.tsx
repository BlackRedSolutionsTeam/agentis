import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { queryKeys } from '@/shared/api/queryKeys'
import { FALLBACK_CONFIG } from '@/shared/api/configApi'
import { SocialButtons } from './SocialButtons'

function renderWith(providers: { google: boolean; github: boolean }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(queryKeys.config, { ...FALLBACK_CONFIG, providers })
  return render(
    <QueryClientProvider client={client}>
      <SocialButtons callbackPath="/app" onError={() => undefined} />
    </QueryClientProvider>,
  )
}

describe('botões de login social', () => {
  it('provedor sem chave sai desativado, com aria-disabled e a dica do .env', () => {
    renderWith({ google: false, github: true })
    const google = screen.getByRole('button', { name: 'Continuar com Google' })
    expect(google).toHaveProperty('disabled', true)
    expect(google.getAttribute('aria-disabled')).toBe('true')
    expect(google.parentElement?.getAttribute('title')).toBe('Ative com GOOGLE_CLIENT_ID no .env')
  })

  it('provedor com chave fica ativo e sem dica', () => {
    renderWith({ google: false, github: true })
    const github = screen.getByRole('button', { name: 'Continuar com GitHub' })
    expect(github).toHaveProperty('disabled', false)
    expect(github.getAttribute('aria-disabled')).toBe('false')
    expect(github.parentElement?.getAttribute('title')).toBeNull()
  })

  it('sem nenhuma chave os dois saem desativados', () => {
    renderWith({ google: false, github: false })
    expect(screen.getByRole('button', { name: 'Continuar com GitHub' })).toHaveProperty(
      'disabled',
      true,
    )
    expect(
      screen
        .getByRole('button', { name: 'Continuar com GitHub' })
        .parentElement?.getAttribute('title'),
    ).toBe('Ative com GITHUB_CLIENT_ID no .env')
  })
})
