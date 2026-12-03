import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { WEB_ORIGIN, createTestApp, problemSchema, readJson } from './helpers'

const t = createTestApp()
beforeEach(() => t.reset())
afterAll(() => t.close())

describe('base da API', () => {
  it('GET /api/health responde ok com a versão', async () => {
    const response = await t.call('/api/health')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok', version: '0.1.0' })
  })

  it('rota desconhecida responde 404 em problem+json com requestId', async () => {
    const response = await t.call('/api/nao-existe')
    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('application/problem+json')
    const problem = await readJson(response, problemSchema)
    expect(problem.code).toBe('not_found')
    expect(problem.requestId).toBe(response.headers.get('x-request-id'))
  })

  it('envia cabeçalhos de segurança e nunca libera CORS', async () => {
    const response = await t.call('/api/health', { origin: 'https://evil.example' })
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(response.headers.get('cross-origin-opener-policy')).toBe('same-origin')
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(response.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('GET /api/config informa provedores sociais, MCP e política de senha', async () => {
    const config = await readJson(
      await t.call('/api/config'),
      z.object({
        providers: z.object({ google: z.boolean(), github: z.boolean() }),
        mcpUrl: z.string(),
        emailVerificationRequired: z.boolean(),
        password: z.object({ minLength: z.number(), maxLength: z.number() }),
        captchaSiteKey: z.string().nullable(),
      }),
    )
    expect(config.providers).toEqual({ google: false, github: false })
    expect(config.mcpUrl).toBe('http://localhost:3000/api/mcp')
    expect(config.emailVerificationRequired).toBe(true)
    expect(config.password).toEqual({ minLength: 8, maxLength: 128 })
    expect(config.captchaSiteKey).toBeNull()
  })

  it('com Turnstile ligado, /api/config expõe só a chave do site e o login exige o captcha', async () => {
    const withCaptcha = createTestApp({
      env: { TURNSTILE_SITE_KEY: 'chave-do-site', TURNSTILE_SECRET_KEY: 'chave-secreta' },
    })
    const config = await readJson(
      await withCaptcha.call('/api/config'),
      z.object({ captchaSiteKey: z.string().nullable() }),
    )
    const body = JSON.stringify(config)
    const paths = [
      '/api/auth/sign-in/email',
      '/api/auth/sign-up/email',
      '/api/auth/request-password-reset',
    ]
    const responses = await Promise.all(
      paths.map((path) =>
        withCaptcha.call(path, {
          json: { email: 'alguem@example.com', password: 'senha-qualquer-123', name: 'Alguém' },
        }),
      ),
    )
    const codes = await Promise.all(
      responses.map(async (response) =>
        readJson(response, z.object({ code: z.string() })).then((error) => error.code),
      ),
    )
    await withCaptcha.close()
    expect(config.captchaSiteKey).toBe('chave-do-site')
    expect(body).not.toContain('chave-secreta')
    expect(responses.map((response) => response.status)).toEqual([400, 400, 400])
    expect(codes).toEqual(['MISSING_RESPONSE', 'MISSING_RESPONSE', 'MISSING_RESPONSE'])
  })

  it('GET /api/config liga o provedor só quando as duas chaves existem', async () => {
    const withKeys = createTestApp({
      env: {
        GOOGLE_CLIENT_ID: 'id',
        GOOGLE_CLIENT_SECRET: 'segredo',
        GITHUB_CLIENT_ID: 'so-o-id',
      },
    })
    const config = await readJson(
      await withKeys.call('/api/config'),
      z.object({ providers: z.object({ google: z.boolean(), github: z.boolean() }) }),
    )
    await withKeys.close()
    expect(config.providers).toEqual({ google: true, github: false })
  })

  it('o login social de provedor sem chaves falha', async () => {
    const response = await t.call('/api/auth/sign-in/social', {
      json: { provider: 'github', callbackURL: WEB_ORIGIN },
    })
    expect(response.status).toBeGreaterThanOrEqual(400)
  })
})
