import { eq, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { mcpTokens, users } from '../src/db/schema'
import type { AppEnv } from '../src/http/context'
import { createErrorHandler } from '../src/http/errors'
import { createSilentLogger } from '../src/logger'
import { mcpBearerAuth, requireScope } from '../src/mcp-tokens/bearer'
import { generateToken, hashToken, looksLikeToken, readBearer } from '../src/mcp-tokens/tokenFormat'
import { createPostgresRateLimiter } from '../src/security/rateLimit'
import {
  createTestApp,
  createUser,
  problemSchema,
  readJson,
  tokenCreatedSchema,
  tokenItemSchema,
  type TestUser,
} from './helpers'

const t = createTestApp()
let user: TestUser
beforeEach(async () => {
  await t.reset()
  user = await createUser(t)
})
afterAll(() => t.close())

async function createToken(
  owner: TestUser,
  overrides: { name?: string; scope?: 'read' | 'write'; expiresInDays?: number } = {},
) {
  const response = await t.call('/api/mcp-tokens', {
    cookie: owner.cookie,
    json: { name: 'Claude Code', scope: 'write', expiresInDays: 30, ...overrides },
  })
  expect(response.status).toBe(201)
  return readJson(response, tokenCreatedSchema)
}

describe('formato do token', () => {
  it('gera agt_ + 32 bytes em base64url e o hash em sha256 hex', () => {
    const generated = generateToken()
    expect(generated.token).toMatch(/^agt_[A-Za-z0-9_-]{43}$/)
    expect(looksLikeToken(generated.token)).toBe(true)
    expect(generated.hash).toMatch(/^[0-9a-f]{64}$/)
    expect(generated.hash).toBe(hashToken(generated.token))
    expect(generated.prefix).toBe(generated.token.slice(0, 8))
    expect(generateToken().token).not.toBe(generated.token)
  })

  it('lê só o esquema Bearer com um token no formato certo', () => {
    const { token } = generateToken()
    expect(readBearer(`Bearer ${token}`)).toBe(token)
    expect(readBearer(`bearer ${token}`)).toBe(token)
    expect(readBearer(token)).toBeNull()
    expect(readBearer('Bearer abc')).toBeNull()
    expect(readBearer(`Basic ${token}`)).toBeNull()
    expect(readBearer(`Bearer ${token} extra`)).toBeNull()
    expect(readBearer(undefined)).toBeNull()
  })
})

describe('rotas de tokens', () => {
  it('cria mostrando o token uma única vez e guarda só o hash', async () => {
    const created = await createToken(user, { name: 'Meu Claude' })
    expect(created.token).toMatch(/^agt_/)
    expect(created.item).toMatchObject({ name: 'Meu Claude', scope: 'write', lastUsedAt: null })
    expect(created.item.prefix).toBe(created.token.slice(0, 8))
    const days = (new Date(created.item.expiresAt).getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(29.9)
    expect(days).toBeLessThan(30.1)

    const [row] = await t.db.select().from(mcpTokens)
    expect(row?.tokenHash).toBe(hashToken(created.token))
    const dump = JSON.stringify(row)
    expect(dump).not.toContain(created.token)

    const list = await t.call('/api/mcp-tokens', { cookie: user.cookie })
    const text = await list.text()
    expect(text).not.toContain(created.token)
    const items = z.object({ items: z.array(tokenItemSchema) }).parse(JSON.parse(text)).items
    expect(items.map((item) => item.id)).toEqual([created.item.id])
  })

  it('não guarda o token em claro em nenhuma coluna do banco', async () => {
    const created = await createToken(user)
    const found = await t.db.execute<{ hit: boolean }>(sql`
      select exists (select 1 from mcp_tokens m where m::text like ${`%${created.token}%`}) as hit
    `)
    expect([...found][0]?.hit).toBe(false)
  })

  it('valida nome, escopo e validade com 422', async () => {
    const post = (json: unknown) => t.call('/api/mcp-tokens', { cookie: user.cookie, json })
    expect((await post({ name: '', scope: 'read', expiresInDays: 7 })).status).toBe(422)
    expect((await post({ name: 'x', scope: 'admin', expiresInDays: 7 })).status).toBe(422)
    expect((await post({ name: 'x', scope: 'read', expiresInDays: 10 })).status).toBe(422)
    expect((await post({ name: 'x', scope: 'read' })).status).toBe(422)
    expect((await post({ name: 'x'.repeat(81), scope: 'read', expiresInDays: 7 })).status).toBe(422)
    for (const days of [7, 30, 90, 365]) {
      expect((await post({ name: 'ok', scope: 'read', expiresInDays: days })).status).toBe(201)
    }
  })

  it('lista só os ativos, do mais novo para o mais velho, e some o revogado', async () => {
    const first = await createToken(user, { name: 'primeiro' })
    const second = await createToken(user, { name: 'segundo' })
    const revoked = await t.call(`/api/mcp-tokens/${first.item.id}`, {
      method: 'DELETE',
      cookie: user.cookie,
    })
    expect(revoked.status).toBe(204)
    const list = await t.call('/api/mcp-tokens', { cookie: user.cookie })
    const items = z.object({ items: z.array(tokenItemSchema) }).parse(await list.json()).items
    expect(items.map((item) => item.name)).toEqual(['segundo'])
    expect(second.item.name).toBe('segundo')
    expect(
      (await t.call(`/api/mcp-tokens/${first.item.id}`, { method: 'DELETE', cookie: user.cookie }))
        .status,
    ).toBe(404)
  })

  it('limita a 20 tokens ativos', async () => {
    await t.db.execute(sql`
      insert into mcp_tokens (user_id, name, token_hash, token_prefix, scope, expires_at)
      select ${user.id}, 'T' || n, 'hash' || n, 'agt_xxxx', 'read', now() + interval '1 day'
      from generate_series(1, 20) n
    `)
    const response = await t.call('/api/mcp-tokens', {
      cookie: user.cookie,
      json: { name: 'um a mais', scope: 'read', expiresInDays: 7 },
    })
    expect(response.status).toBe(409)
    expect((await readJson(response, problemSchema)).code).toBe('token_limit')
  })

  it('um usuário não lista nem revoga o token de outro', async () => {
    const created = await createToken(user)
    const other = await createUser(t)
    const list = await t.call('/api/mcp-tokens', { cookie: other.cookie })
    expect(z.object({ items: z.array(z.unknown()) }).parse(await list.json()).items).toEqual([])
    const revoke = await t.call(`/api/mcp-tokens/${created.item.id}`, {
      method: 'DELETE',
      cookie: other.cookie,
    })
    expect(revoke.status).toBe(404)
    const stillValid = await t.services.mcpTokens.verifyToken(created.token, {
      requireVerifiedEmail: true,
    })
    expect(stillValid?.userId).toBe(user.id)
  })

  it('o token não autentica as rotas REST', async () => {
    const created = await createToken(user)
    const response = await t.call('/api/workflows', {
      headers: { authorization: `Bearer ${created.token}` },
    })
    expect(response.status).toBe(401)
  })

  it('limita a criação a 10 tokens por hora', async () => {
    const limited = createTestApp({ rateLimit: true })
    await limited.reset()
    const person = await createUser(limited)
    const statuses: number[] = []
    for (let index = 0; index < 11; index += 1) {
      const response = await limited.call('/api/mcp-tokens', {
        cookie: person.cookie,
        json: { name: `t${index}`, scope: 'read', expiresInDays: 7 },
      })
      statuses.push(response.status)
    }
    await limited.close()
    expect(statuses.slice(0, 10).every((status) => status === 201)).toBe(true)
    expect(statuses[10]).toBe(429)
  })
})

describe('verificação do token (verifyToken)', () => {
  it('aceita um token ativo e devolve usuário, escopo e nome', async () => {
    const created = await createToken(user, { scope: 'read', name: 'Leitura' })
    const verified = await t.services.mcpTokens.verifyToken(created.token, {
      requireVerifiedEmail: true,
    })
    expect(verified).toMatchObject({ userId: user.id, scope: 'read', tokenName: 'Leitura' })
    expect(verified?.tokenId).toBe(created.item.id)
  })

  it('recusa token desconhecido, revogado, vencido e de e-mail não verificado', async () => {
    expect(
      await t.services.mcpTokens.verifyToken(generateToken().token, {
        requireVerifiedEmail: false,
      }),
    ).toBeNull()

    const revoked = await createToken(user)
    await t.services.mcpTokens.revoke(user.id, revoked.item.id)
    expect(
      await t.services.mcpTokens.verifyToken(revoked.token, { requireVerifiedEmail: false }),
    ).toBeNull()

    const expired = await createToken(user)
    await t.db
      .update(mcpTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(mcpTokens.id, expired.item.id))
    expect(
      await t.services.mcpTokens.verifyToken(expired.token, { requireVerifiedEmail: false }),
    ).toBeNull()

    const live = await createToken(user)
    await t.db.update(users).set({ emailVerified: false }).where(eq(users.id, user.id))
    expect(
      await t.services.mcpTokens.verifyToken(live.token, { requireVerifiedEmail: true }),
    ).toBeNull()
    expect(
      (await t.services.mcpTokens.verifyToken(live.token, { requireVerifiedEmail: false }))?.userId,
    ).toBe(user.id)
  })

  it('grava o último uso no máximo uma vez por minuto', async () => {
    const created = await createToken(user)
    await t.services.mcpTokens.recordUse(created.item.id, 'claude-code')
    const [first] = await t.db.select().from(mcpTokens)
    expect(first?.lastUsedAt).not.toBeNull()
    expect(first?.lastUsedClient).toBe('claude-code')
    await t.services.mcpTokens.recordUse(created.item.id, 'outro-cliente')
    const [second] = await t.db.select().from(mcpTokens)
    expect(second?.lastUsedAt?.getTime()).toBe(first?.lastUsedAt?.getTime())
    expect(second?.lastUsedClient).toBe('claude-code')
    await t.db.execute(sql`update mcp_tokens set last_used_at = now() - interval '2 minutes'`)
    await t.services.mcpTokens.recordUse(created.item.id, 'outro-cliente')
    const [third] = await t.db.select().from(mcpTokens)
    expect(third?.lastUsedClient).toBe('outro-cliente')
  })
})

describe('middleware de Bearer para o MCP', () => {
  function buildMcpApp(limiter = createPostgresRateLimiter(t.db)) {
    const app = new Hono<AppEnv>()
    app.use('*', async (context, next) => {
      context.set('requestId', 'teste')
      await next()
    })
    app.onError(createErrorHandler(createSilentLogger()))
    app.use(
      '/mcp',
      mcpBearerAuth({
        service: t.services.mcpTokens,
        limiter,
        webOrigins: ['http://localhost:5173'],
        allowedHosts: ['localhost:3000'],
        requireVerifiedEmail: true,
      }),
    )
    app.get('/mcp', (context) =>
      context.json({ userId: context.var.mcp.userId, scope: context.var.mcp.scope }),
    )
    app.post('/mcp', (context) => {
      requireScope(context, 'write')
      return context.json({ wrote: true })
    })
    return app
  }

  const call = (app: Hono<AppEnv>, init: RequestInit = {}, path = '/mcp') =>
    app.request(`http://localhost:3000${path}`, init)

  it('sem Bearer responde 401 com WWW-Authenticate', async () => {
    const response = await call(buildMcpApp())
    expect(response.status).toBe(401)
    expect(response.headers.get('www-authenticate')).toBe('Bearer realm="agentis"')
  })

  it('token válido passa e o usuário vem do token, nunca do corpo', async () => {
    const created = await createToken(user, { scope: 'read' })
    const response = await call(buildMcpApp(), {
      headers: { authorization: `Bearer ${created.token}` },
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ userId: user.id, scope: 'read' })
    const [row] = await t.db.select().from(mcpTokens)
    expect(row?.lastUsedAt).not.toBeNull()
  })

  it('token revogado, vencido ou de usuário excluído responde 401', async () => {
    const app = buildMcpApp()
    const revoked = await createToken(user)
    await t.services.mcpTokens.revoke(user.id, revoked.item.id)
    const expired = await createToken(user)
    await t.db
      .update(mcpTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(mcpTokens.id, expired.item.id))
    const doomed = await createUser(t)
    const gone = await createToken(doomed)
    await t.db.delete(users).where(eq(users.id, doomed.id))
    for (const token of [revoked.token, expired.token, gone.token]) {
      const response = await call(app, { headers: { authorization: `Bearer ${token}` } })
      expect(response.status).toBe(401)
    }
  })

  it('recusa token na URL, cookie de sessão sozinho e Origin ou Host estranhos', async () => {
    const created = await createToken(user)
    const app = buildMcpApp()
    const bearer = { authorization: `Bearer ${created.token}` }
    expect(
      (await call(app, { headers: bearer }, `/mcp?access_token=${created.token}`)).status,
    ).toBe(401)
    expect((await call(app, { headers: { cookie: user.cookie } })).status).toBe(401)
    expect(
      (await call(app, { headers: { ...bearer, origin: 'https://evil.example' } })).status,
    ).toBe(403)
    const wrongHost = await app.request('http://evil.example/mcp', { headers: bearer })
    expect(wrongHost.status).toBe(403)
  })

  it('escopo de leitura não escreve: insufficient_scope', async () => {
    const reader = await createToken(user, { scope: 'read' })
    const writer = await createToken(user, { scope: 'write' })
    const app = buildMcpApp()
    const denied = await call(app, {
      method: 'POST',
      headers: { authorization: `Bearer ${reader.token}` },
    })
    expect(denied.status).toBe(403)
    expect((await readJson(denied, problemSchema)).code).toBe('insufficient_scope')
    const allowed = await call(app, {
      method: 'POST',
      headers: { authorization: `Bearer ${writer.token}` },
    })
    expect(allowed.status).toBe(200)
  })

  it('passa de 120 chamadas por minuto em um token e recebe 429 com Retry-After', async () => {
    const created = await createToken(user)
    const app = buildMcpApp()
    const headers = { authorization: `Bearer ${created.token}` }
    let last = 200
    let retryAfter: string | null = null
    for (let index = 0; index < 121; index += 1) {
      const response = await call(app, { headers })
      last = response.status
      retryAfter = response.headers.get('retry-after')
    }
    expect(last).toBe(429)
    expect(retryAfter).not.toBeNull()
  })
})
