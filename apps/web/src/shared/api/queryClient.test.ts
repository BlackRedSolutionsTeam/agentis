import { describe, expect, it, vi } from 'vitest'
import { ApiError } from './http'
import { createQueryClient } from './queryClient'

function unauthorized(): ApiError {
  return new ApiError({ status: 401, code: 'unauthorized', message: 'Sessão expirada.' })
}

describe('queryClient', () => {
  it('um 401 limpa o cache do usuário anterior e avisa a sessão', async () => {
    const onUnauthorized = vi.fn()
    const client = createQueryClient(onUnauthorized)
    client.setQueryData(['workflows', 'all'], [{ id: 'do-usuario-anterior' }])
    client.setQueryData(['mcp-tokens'], { items: [] })

    await client
      .fetchQuery({
        queryKey: ['qualquer'],
        queryFn: () => Promise.reject(unauthorized()),
        retry: false,
      })
      .catch(() => undefined)

    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(client.getQueryData(['workflows', 'all'])).toBeUndefined()
    expect(client.getQueryData(['mcp-tokens'])).toBeUndefined()
  })

  it('outros erros não limpam o cache', async () => {
    const onUnauthorized = vi.fn()
    const client = createQueryClient(onUnauthorized)
    client.setQueryData(['workflows', 'all'], [{ id: 'a' }])
    await client
      .fetchQuery({
        queryKey: ['falha'],
        queryFn: () =>
          Promise.reject(new ApiError({ status: 500, code: 'internal', message: 'x' })),
        retry: false,
      })
      .catch(() => undefined)
    expect(onUnauthorized).not.toHaveBeenCalled()
    expect(client.getQueryData(['workflows', 'all'])).toEqual([{ id: 'a' }])
  })
})
