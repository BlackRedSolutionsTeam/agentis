import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Hono } from 'hono'
import { z } from 'zod'
import { createErrorHandler } from '../src/http/errors'
import { createLogger, type Logger } from '../src/logger'
import { createConsoleMailer } from '../src/mail/consoleMailer'
import { verifyEmailMessage } from '../src/mail/templates'
import type { AppEnv } from '../src/http/context'
import { allowedWebOrigins, loadEnv } from '../src/env'
import { createPostgresRateLimiter } from '../src/security/rateLimit'
import {
  TEST_PASSWORD,
  createTestApp,
  createUser,
  createWorkflow,
  problemSchema,
  readJson,
  type TestUser,
} from './helpers'
import { teamWorkspace } from './workspaces'

const limited = createTestApp({ rateLimit: true })
const plain = createTestApp()
beforeEach(async () => {
  await limited.reset()
  await plain.reset()
})
afterAll(async () => {
  await limited.close()
  await plain.close()
})

const login = (email: string, ip: string, extra: Record<string, string> = {}) =>
  limited.call('/api/auth/sign-in/email', {
    ip,
    headers: extra,
    json: { email, password: 'senha-errada-123456' },
  })

describe('rate limit do login e do cadastro', () => {
  it('o sexto login errado em 60 s do mesmo IP recebe 429 com Retry-After', async () => {
    const statuses: number[] = []
    let retryAfter: string | null = null
    for (let index = 0; index < 6; index += 1) {
      const response = await login('ana@example.com', '10.0.0.1')
      statuses.push(response.status)
      retryAfter = response.headers.get('retry-after')
    }
    expect(statuses.slice(0, 5).every((status) => status === 401)).toBe(true)
    expect(statuses[5]).toBe(429)
    expect(Number(retryAfter)).toBeGreaterThan(0)
  })

  it('IP forjado em X-Forwarded-For não muda a chave do limite', async () => {
    let last = 0
    for (let index = 0; index < 6; index += 1) {
      last = (await login('ana@example.com', '10.0.0.2', { 'x-forwarded-for': `9.9.9.${index}` }))
        .status
    }
    expect(last).toBe(429)
  })

  it('IPs diferentes têm limites separados', async () => {
    for (let index = 0; index < 5; index += 1) await login('ana@example.com', '10.0.0.3')
    expect((await login('ana@example.com', '10.0.0.4')).status).toBe(401)
  })

  it('falhas de outros IPs não trancam o dono: o login certo de um IP novo continua passando', async () => {
    const victim = await createUser(limited, { email: 'vitima@example.com' })
    for (let index = 0; index < 12; index += 1) {
      expect((await login(victim.email, `10.1.0.${index}`)).status).toBe(401)
    }
    const owner = await limited.call('/api/auth/sign-in/email', {
      ip: '10.1.1.1',
      json: { email: victim.email, password: victim.password },
    })
    expect(owner.status).toBe(200)
  })

  it('o balde só por e-mail, mais folgado, fecha depois de 50 falhas', async () => {
    const victim = await createUser(limited, { email: 'muitas@example.com' })
    for (let index = 0; index < 50; index += 1) {
      expect((await login(victim.email, `10.1.3.${index}`)).status).toBe(401)
    }
    expect((await login(victim.email, '10.1.4.1')).status).toBe(429)
    expect((await login('outro@example.com', '10.1.4.2')).status).toBe(401)
  })

  it('login certo não consome o balde de falhas', async () => {
    const user = await createUser(limited, { email: 'certo@example.com' })
    for (let index = 0; index < 4; index += 1) {
      const response = await limited.call('/api/auth/sign-in/email', {
        ip: '10.1.5.1',
        json: { email: user.email, password: user.password },
      })
      expect(response.status).toBe(200)
    }
  })

  it('o quarto cadastro em 10 min do mesmo IP recebe 429', async () => {
    const statuses: number[] = []
    for (let index = 0; index < 4; index += 1) {
      const response = await limited.call('/api/auth/sign-up/email', {
        ip: '10.2.0.1',
        json: { name: 'P', email: `p${index}@example.com`, password: TEST_PASSWORD },
      })
      statuses.push(response.status)
    }
    expect(statuses).toEqual([200, 200, 200, 429])
  })

  it('o quarto pedido de recuperação do mesmo e-mail e do mesmo IP em 1 h recebe 429', async () => {
    const statuses: number[] = []
    for (let index = 0; index < 4; index += 1) {
      const response = await limited.call('/api/auth/request-password-reset', {
        ip: '10.3.0.1',
        json: { email: 'ana@example.com' },
      })
      statuses.push(response.status)
    }
    expect(statuses.slice(0, 3).every((status) => status === 200)).toBe(true)
    expect(statuses[3]).toBe(429)
  })

  it('pedidos de recuperação de IPs diferentes não trancam o dono nem mudam a resposta', async () => {
    const owner = await createUser(limited, { email: 'dono@example.com' })
    for (let index = 0; index < 3; index += 1) {
      const response = await limited.call('/api/auth/request-password-reset', {
        ip: `10.3.1.${index}`,
        json: { email: owner.email },
      })
      expect(response.status).toBe(200)
    }
    const fromNewIp = await limited.call('/api/auth/request-password-reset', {
      ip: '10.3.2.1',
      json: { email: owner.email },
    })
    expect(fromNewIp.status).toBe(200)
    expect(limited.mailer.lastTo(owner.email, 'reset-password')).toBeDefined()
  })

  it('estourado o limite global do e-mail, responde o mesmo 200 genérico sem mandar o e-mail', async () => {
    const owner = await createUser(limited, { email: 'global@example.com' })
    const normal = await limited.call('/api/auth/request-password-reset', {
      ip: '10.3.3.0',
      json: { email: owner.email },
    })
    const normalBody = await normal.text()
    for (let index = 1; index < 10; index += 1) {
      await limited.call('/api/auth/request-password-reset', {
        ip: `10.3.3.${index}`,
        json: { email: owner.email },
      })
    }
    const sentBefore = limited.mailer.outbox.length
    const over = await limited.call('/api/auth/request-password-reset', {
      ip: '10.3.4.1',
      json: { email: owner.email },
    })
    expect(over.status).toBe(200)
    expect(await over.text()).toBe(normalBody)
    expect(limited.mailer.outbox.length).toBe(sentBefore)
  })

  it('o quarto reenvio de verificação do mesmo e-mail e IP em 1 h recebe 429', async () => {
    const statuses: number[] = []
    for (let index = 0; index < 4; index += 1) {
      const response = await limited.call('/api/auth/send-verification-email', {
        ip: '10.4.0.1',
        json: { email: 'ana@example.com' },
      })
      statuses.push(response.status)
    }
    expect(statuses[3]).toBe(429)
  })

  it('get-session não tem limite', async () => {
    for (let index = 0; index < 30; index += 1) {
      const response = await limited.call('/api/auth/get-session', { ip: '10.5.0.1' })
      expect(response.status).toBe(200)
    }
  })
})

describe('rate limit da API logada', () => {
  it('o 121º salvamento em 1 minuto recebe 429', async () => {
    const user = await createUser(limited)
    const created = await createWorkflow(limited, user)
    const document = { ...teamWorkspace('X'), id: created.id }
    let last = 0
    for (let index = 0; index < 121; index += 1) {
      last = (
        await limited.call(`/api/workflows/${created.id}`, {
          method: 'PUT',
          cookie: user.cookie,
          json: { revision: 1, document },
        })
      ).status
    }
    expect(last).toBe(429)
  })

  it('a janela reinicia e o store é atômico', async () => {
    const limiter = createPostgresRateLimiter(plain.db)
    const rule = { window: 60, max: 2 }
    const results = await Promise.all(
      Array.from({ length: 5 }, () => limiter.consume('chave', rule)),
    )
    expect(results.filter((result) => result.allowed)).toHaveLength(2)
    await plain.db.execute(
      (await import('drizzle-orm'))
        .sql`update rate_limits set reset_at = now() - interval '1 second'`,
    )
    expect((await limiter.consume('chave', rule)).allowed).toBe(true)
  })
})

describe('limite de escritas grandes', () => {
  function bigDocument(id: string) {
    const ws = teamWorkspace('Grande')
    const files = Array.from({ length: 6 }, (_, index) => ({
      id: `arquivo-${index}`,
      path: `ref/parte-${index}.md`,
      content: 'x'.repeat(200_000),
    }))
    return { ...ws, id, skills: ws.skills.map((skill) => ({ ...skill, files })) }
  }

  async function saveBig(user: TestUser, id: string, revision: number): Promise<Response> {
    return limited.call(`/api/workflows/${id}`, {
      method: 'PUT',
      cookie: user.cookie,
      json: { revision, document: bigDocument(id) },
    })
  }

  it('o 31º salvamento acima de 1 MB em 1 h recebe 429, e o limite é por usuário', async () => {
    const user = await createUser(limited)
    const other = await createUser(limited)
    const created = await createWorkflow(limited, user)
    const statuses: number[] = []
    let revision = created.revision
    for (let index = 0; index < 31; index += 1) {
      const response = await saveBig(user, created.id, revision)
      statuses.push(response.status)
      if (response.ok)
        revision = z.object({ revision: z.number() }).parse(await response.json()).revision
    }
    expect(statuses.slice(0, 30).every((status) => status === 200)).toBe(true)
    expect(statuses[30]).toBe(429)
    const mine = await createWorkflow(limited, other)
    expect((await saveBig(other, mine.id, mine.revision)).status).toBe(200)
  })
})

describe('CSRF e tipo de conteúdo', () => {
  it('POST com Origin de outro site recebe 403', async () => {
    const user = await createUser(plain)
    const response = await plain.call('/api/workflows', {
      cookie: user.cookie,
      origin: 'https://evil.example',
      json: { name: 'X' },
    })
    expect(response.status).toBe(403)
    expect((await readJson(response, problemSchema)).code).toBe('forbidden_origin')
  })

  it('em dev aceita o gêmeo loopback da origem do app e em produção só a origem exata', async () => {
    const user = await createUser(plain)
    const response = await plain.call('/api/workflows', {
      cookie: user.cookie,
      origin: 'http://127.0.0.1:5173',
      json: { name: 'Pelo IP' },
    })
    expect(response.status).toBe(201)
    const base = {
      DATABASE_URL: 'postgres://x',
      BETTER_AUTH_SECRET: 'x'.repeat(40),
      BETTER_AUTH_URL: 'http://localhost:5173',
      WEB_ORIGIN: 'http://localhost:5173',
    }
    expect(allowedWebOrigins(loadEnv(base))).toEqual([
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ])
    expect(
      allowedWebOrigins(
        loadEnv({
          ...base,
          NODE_ENV: 'production',
          WEB_ORIGIN: 'https://app.example.com',
          MAIL_DRIVER: 'memory',
        }),
      ),
    ).toEqual(['https://app.example.com'])
  })

  it('Sec-Fetch-Site cross-site é recusado e same-origin aceito', async () => {
    const user = await createUser(plain)
    const crossSite = await plain.call('/api/workflows', {
      cookie: user.cookie,
      headers: { 'sec-fetch-site': 'cross-site' },
      json: { name: 'X' },
    })
    expect(crossSite.status).toBe(403)
    const sameOrigin = await plain.call('/api/workflows', {
      cookie: user.cookie,
      headers: { 'sec-fetch-site': 'same-origin' },
      json: { name: 'X' },
    })
    expect(sameOrigin.status).toBe(201)
  })

  it('formulário e texto puro recebem 415', async () => {
    const user = await createUser(plain)
    for (const contentType of [
      'application/x-www-form-urlencoded',
      'text/plain',
      'multipart/form-data',
    ]) {
      const response = await plain.call('/api/workflows', {
        cookie: user.cookie,
        text: 'name=X',
        contentType,
      })
      expect(response.status).toBe(415)
      expect((await readJson(response, problemSchema)).code).toBe('unsupported_media_type')
    }
  })

  it('cliente sem Origin (curl, MCP) é aceito, pois não carrega cookie de navegador', async () => {
    const user = await createUser(plain)
    const response = await plain.call('/api/workflows', {
      cookie: user.cookie,
      origin: null,
      json: {},
    })
    expect(response.status).toBe(201)
  })

  it('nenhuma resposta libera CORS', async () => {
    const user = await createUser(plain)
    for (const path of ['/api/workflows', '/api/config', '/api/mcp-tokens', '/api/health']) {
      const response = await plain.call(path, {
        cookie: user.cookie,
        origin: 'https://evil.example',
      })
      expect(response.headers.get('access-control-allow-origin')).toBeNull()
    }
    const preflight = await plain.call('/api/workflows', {
      method: 'OPTIONS',
      origin: 'https://evil.example',
      headers: { 'access-control-request-method': 'POST' },
    })
    expect(preflight.headers.get('access-control-allow-origin')).toBeNull()
  })
})

describe('erros e logs', () => {
  it('erro inesperado vira 500 genérico com requestId e sem vazar o detalhe', async () => {
    const lines: string[] = []
    const logger: Logger = {
      debug: () => undefined,
      info: () => undefined,
      warn: () => undefined,
      error: (message, fields) => lines.push(JSON.stringify({ message, ...fields })),
      devOutput: () => undefined,
    }
    const app = new Hono<AppEnv>()
    app.use('*', async (context, next) => {
      context.set('requestId', 'req-1')
      await next()
    })
    app.onError(createErrorHandler(logger))
    app.get('/boom', () => {
      throw new Error('select * from users where password = hunter2')
    })
    const response = await app.request('/boom')
    expect(response.status).toBe(500)
    const text = await response.text()
    expect(text).not.toContain('hunter2')
    expect(text).not.toContain('select')
    const problem = problemSchema.parse(JSON.parse(text))
    expect(problem).toMatchObject({ code: 'internal', requestId: 'req-1', status: 500 })
    expect(lines).toHaveLength(1)
  })

  it('os logs de login, recuperação e token não trazem senha, token, cookie nem e-mail', async () => {
    const written: string[] = []
    const log = vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
      written.push(String(line))
    })
    const error = vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
      written.push(String(line))
    })
    const logged = createTestApp({ logger: createLogger('debug') })
    try {
      await logged.reset()
      const user = await createUser(logged, { email: 'sigilo@example.com' })
      await logged.call('/api/auth/request-password-reset', { json: { email: user.email } })
      await logged.call('/api/auth/sign-in/email', {
        json: { email: user.email, password: 'errada-errada-12' },
      })
      const created = z.object({ token: z.string() }).parse(
        await (
          await logged.call('/api/mcp-tokens', {
            cookie: user.cookie,
            json: { name: 'x', scope: 'read', expiresInDays: 7 },
          })
        ).json(),
      )
      const reset = logged.mailer.lastTo(user.email, 'reset-password')?.link ?? ''
      const secrets = [
        TEST_PASSWORD,
        'errada-errada-12',
        user.email,
        created.token,
        user.cookie.split('=')[1] ?? 'cookie',
        new URL(reset).searchParams.get('token') ?? 'token',
      ]
      const everything = written.join('\n')
      expect(everything.length).toBeGreaterThan(0)
      for (const secret of secrets) expect(everything).not.toContain(secret)
    } finally {
      log.mockRestore()
      error.mockRestore()
      await logged.close()
    }
  })

  it('o e-mail de mentira vai para o console com [dev-mail] e nunca para o log estruturado', async () => {
    const output: string[] = []
    const structured: string[] = []
    const logger: Logger = {
      debug: (m) => structured.push(m),
      info: (m) => structured.push(m),
      warn: (m) => structured.push(m),
      error: (m) => structured.push(m),
      devOutput: (text) => output.push(text),
    }
    await createConsoleMailer(logger).send(
      verifyEmailMessage(
        { email: 'a@example.com', name: 'A' },
        'http://x/verificar-email?token=abc',
      ),
    )
    expect(output.join('\n')).toContain('[dev-mail]')
    expect(output.join('\n')).toContain('token=abc')
    expect(structured).toEqual([])
  })
})

describe('variáveis de ambiente', () => {
  const base = {
    DATABASE_URL: 'postgres://x',
    BETTER_AUTH_SECRET: 'x'.repeat(32),
    BETTER_AUTH_URL: 'http://localhost:5173',
    WEB_ORIGIN: 'http://localhost:5173',
  }

  it('falha no boot sem segredo, com segredo curto ou sem banco', () => {
    expect(() => loadEnv({ ...base, BETTER_AUTH_SECRET: undefined })).toThrow(/BETTER_AUTH_SECRET/)
    expect(() => loadEnv({ ...base, BETTER_AUTH_SECRET: 'curto' })).toThrow(/BETTER_AUTH_SECRET/)
    expect(() => loadEnv({ ...base, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/)
    expect(() => loadEnv({ ...base, BETTER_AUTH_SECRET: '' })).toThrow(/BETTER_AUTH_SECRET/)
  })

  it('em produção recusa o e-mail de console e o segredo de desenvolvimento', () => {
    const production = { ...base, NODE_ENV: 'production', MAIL_DRIVER: 'memory' }
    expect(() => loadEnv({ ...production, MAIL_DRIVER: 'console' })).toThrow(/MAIL_DRIVER/)
    expect(() =>
      loadEnv({ ...production, BETTER_AUTH_SECRET: `dev-only-${'x'.repeat(30)}` }),
    ).toThrow(/BETTER_AUTH_SECRET/)
    expect(loadEnv(production).NODE_ENV).toBe('production')
  })

  it('chaves sociais em branco contam como ausentes e os padrões são seguros', () => {
    const env = loadEnv({ ...base, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' })
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined()
    expect(env.REQUIRE_EMAIL_VERIFICATION).toBe(true)
    expect(env.MAIL_DRIVER).toBe('console')
  })
})

describe('métodos sem corpo', () => {
  it('DELETE e POST sem corpo nem Content-Type passam, como no curl e no fetch', async () => {
    const user = await createUser(plain)
    const created = await createWorkflow(plain, user)
    const removed = await plain.app.request(`/api/workflows/${created.id}`, {
      method: 'DELETE',
      headers: { origin: 'http://localhost:5173', cookie: user.cookie },
    })
    expect(removed.status).toBe(204)
    const restored = await plain.app.request(`/api/workflows/${created.id}/restore`, {
      method: 'POST',
      headers: { origin: 'http://localhost:5173', cookie: user.cookie, 'content-length': '0' },
    })
    expect(restored.status).toBe(200)
  })

  it('corpo sem Content-Type é recusado', async () => {
    const user = await createUser(plain)
    const response = await plain.app.request('/api/workflows', {
      method: 'POST',
      headers: { origin: 'http://localhost:5173', cookie: user.cookie, 'content-length': '2' },
      body: new Uint8Array([123, 125]),
    })
    expect(response.status).toBe(415)
  })
})

describe('Cache-Control das rotas privadas', () => {
  it('workflows e tokens MCP respondem no-store', async () => {
    const user = await createUser(plain)
    const created = await createWorkflow(plain, user)
    const paths = ['/api/workflows', `/api/workflows/${created.id}`, '/api/mcp-tokens']
    for (const path of paths) {
      const response = await plain.call(path, { cookie: user.cookie })
      expect(response.status).toBe(200)
      expect(response.headers.get('cache-control')).toBe('no-store')
    }
  })
})
