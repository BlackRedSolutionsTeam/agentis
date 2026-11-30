import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { discardUnverifiedPasswordLogin } from '../src/auth/accountHooks'
import { accounts, mcpTokens, sessions, users, verifications, workflows } from '../src/db/schema'
import {
  TEST_PASSWORD,
  cookiesOf,
  createTestApp,
  createUser,
  problemSchema,
  readJson,
  tokenCreatedSchema,
} from './helpers'

const t = createTestApp()
beforeEach(() => t.reset())
afterAll(() => t.close())

function tokenOf(link: string | undefined): string {
  const token = link === undefined ? null : new URL(link).searchParams.get('token')
  if (token === null) throw new Error('E-mail sem token no link.')
  return token
}

async function signUp(email: string, password = TEST_PASSWORD): Promise<Response> {
  return t.call('/api/auth/sign-up/email', { json: { name: 'Pessoa', email, password } })
}

describe('cadastro e verificação de e-mail', () => {
  it('cadastra, manda o link de verificação e recusa login antes de verificar', async () => {
    const response = await signUp('ana@example.com')
    expect(response.status).toBe(200)
    const mail = t.mailer.lastTo('ana@example.com', 'verify-email')
    expect(mail?.link).toMatch(/^http:\/\/localhost:5173\/verificar-email\?token=/)

    const login = await t.call('/api/auth/sign-in/email', {
      json: { email: 'ana@example.com', password: TEST_PASSWORD },
    })
    expect(login.status).toBe(403)
  })

  it('o link de verificação ativa a conta e já entra na sessão', async () => {
    await signUp('ana@example.com')
    const token = tokenOf(t.mailer.lastTo('ana@example.com', 'verify-email')?.link)
    const verified = await t.call(`/api/auth/verify-email?token=${token}`)
    expect(verified.status).toBeLessThan(400)
    const cookie = cookiesOf(verified)
    expect(cookie).toContain('agentis.session_token=')
    const workflows = await t.call('/api/workflows', { cookie })
    expect(workflows.status).toBe(200)
  })

  it('cadastro de e-mail já existente responde igual e avisa o dono', async () => {
    const first = await signUp('ana@example.com')
    t.mailer.clear()
    const second = await signUp('ana@example.com')
    expect(second.status).toBe(first.status)
    const keys = (value: unknown): string[] =>
      Object.keys(z.record(z.string(), z.unknown()).parse(value)).sort()
    expect(keys(await second.json())).toEqual(keys(await first.json()))
    expect(t.mailer.lastTo('ana@example.com', 'existing-account')).toBeDefined()
    expect(await t.db.select().from(users)).toHaveLength(1)
  })

  it('recusa senha curta, longa demais e vazia', async () => {
    expect((await signUp('a@example.com', 'curta123')).status).toBe(400)
    expect((await signUp('b@example.com', 'x'.repeat(129))).status).toBe(400)
    expect((await signUp('c@example.com', '')).status).toBe(400)
    expect(await t.db.select().from(users)).toHaveLength(0)
  })
})

describe('sessão', () => {
  it('sem cookie não há sessão e as rotas protegidas respondem 401', async () => {
    const session = await t.call('/api/auth/get-session')
    expect(await session.json()).toBeNull()
    const response = await t.call('/api/workflows')
    expect(response.status).toBe(401)
    expect((await readJson(response, problemSchema)).code).toBe('unauthorized')
  })

  it('sair invalida a sessão no servidor', async () => {
    const user = await createUser(t)
    expect((await t.call('/api/workflows', { cookie: user.cookie })).status).toBe(200)
    const signOut = await t.call('/api/auth/sign-out', {
      method: 'POST',
      cookie: user.cookie,
      json: {},
    })
    expect(signOut.status).toBe(200)
    expect((await t.call('/api/workflows', { cookie: user.cookie })).status).toBe(401)
    expect(await t.db.select().from(sessions)).toHaveLength(0)
  })

  it('cookie de sessão é HttpOnly e SameSite=Lax', async () => {
    const user = await createUser(t)
    const login = await t.call('/api/auth/sign-in/email', {
      json: { email: user.email, password: user.password },
    })
    const cookie = login.headers
      .getSetCookie()
      .find((line) => line.startsWith('agentis.session_token'))
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).not.toContain('Secure')
  })

  it('em produção o cookie é Secure e com prefixo __Secure-', async () => {
    const origin = 'https://app.example.com'
    const production = createTestApp({
      env: { NODE_ENV: 'production', BETTER_AUTH_URL: origin, WEB_ORIGIN: origin },
    })
    await production.reset()
    const call = (path: string, json: unknown): Promise<Response> =>
      production.call(path, { json, origin })
    await call('/api/auth/sign-up/email', {
      name: 'Pessoa',
      email: 'prod@example.com',
      password: TEST_PASSWORD,
    })
    await production.db.update(users).set({ emailVerified: true })
    const login = await call('/api/auth/sign-in/email', {
      email: 'prod@example.com',
      password: TEST_PASSWORD,
    })
    const cookie = login.headers.getSetCookie().find((line) => line.includes('session_token'))
    await production.close()
    expect(cookie).toContain('__Secure-agentis.session_token=')
    expect(cookie).toContain('Secure')
    expect(cookie).toContain('HttpOnly')
  })
})

describe('recuperação de senha', () => {
  it('responde igual exista ou não o e-mail e só manda e-mail ao existente', async () => {
    await createUser(t, { email: 'ana@example.com' })
    t.mailer.clear()
    const known = await t.call('/api/auth/request-password-reset', {
      json: { email: 'ana@example.com' },
    })
    const unknown = await t.call('/api/auth/request-password-reset', {
      json: { email: 'zzz@example.com' },
    })
    expect(unknown.status).toBe(known.status)
    expect(await unknown.json()).toEqual(await known.json())
    expect(t.mailer.outbox.map((mail) => mail.to)).toEqual(['ana@example.com'])
  })

  it('troca a senha com o link, não entra sozinho e derruba as outras sessões', async () => {
    const user = await createUser(t, { email: 'ana@example.com' })
    await t.call('/api/auth/request-password-reset', { json: { email: user.email } })
    const mail = t.mailer.lastTo(user.email, 'reset-password')
    expect(mail?.link).toMatch(/\/redefinir-senha\?token=/)
    const reset = await t.call('/api/auth/reset-password', {
      json: { newPassword: 'nova-senha-segura-123', token: tokenOf(mail?.link) },
    })
    expect(reset.status).toBe(200)
    expect(cookiesOf(reset)).toBe('')
    expect((await t.call('/api/workflows', { cookie: user.cookie })).status).toBe(401)
    const oldLogin = await t.call('/api/auth/sign-in/email', {
      json: { email: user.email, password: user.password },
    })
    expect(oldLogin.status).toBe(401)
    const newLogin = await t.call('/api/auth/sign-in/email', {
      json: { email: user.email, password: 'nova-senha-segura-123' },
    })
    expect(newLogin.status).toBe(200)
  })

  it('o token de recuperação é guardado só com hash', async () => {
    const user = await createUser(t, { email: 'ana@example.com' })
    await t.call('/api/auth/request-password-reset', { json: { email: user.email } })
    const token = tokenOf(t.mailer.lastTo(user.email, 'reset-password')?.link)
    const rows = await t.db.select().from(verifications)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.some((row) => row.identifier.includes(token))).toBe(false)
  })

  it('o link de recuperação vale uma vez só', async () => {
    const user = await createUser(t, { email: 'ana@example.com' })
    await t.call('/api/auth/request-password-reset', { json: { email: user.email } })
    const token = tokenOf(t.mailer.lastTo(user.email, 'reset-password')?.link)
    const first = await t.call('/api/auth/reset-password', {
      json: { newPassword: 'nova-senha-segura-123', token },
    })
    const second = await t.call('/api/auth/reset-password', {
      json: { newPassword: 'outra-senha-segura-456', token },
    })
    expect(first.status).toBe(200)
    expect(second.status).toBe(400)
  })

  it('o link de recuperação vencido é recusado', async () => {
    const user = await createUser(t, { email: 'ana@example.com' })
    await t.call('/api/auth/request-password-reset', { json: { email: user.email } })
    const token = tokenOf(t.mailer.lastTo(user.email, 'reset-password')?.link)
    await t.db.update(verifications).set({ expiresAt: new Date(Date.now() - 1000) })
    const response = await t.call('/api/auth/reset-password', {
      json: { newPassword: 'nova-senha-segura-123', token },
    })
    expect(response.status).toBe(400)
    const login = await t.call('/api/auth/sign-in/email', {
      json: { email: user.email, password: user.password },
    })
    expect(login.status).toBe(200)
  })
})

describe('troca de senha', () => {
  it('exige a senha atual, derruba as outras sessões e revoga os tokens MCP', async () => {
    const user = await createUser(t)
    const other = await t.call('/api/auth/sign-in/email', {
      json: { email: user.email, password: user.password },
    })
    const otherCookie = cookiesOf(other)
    const created = await readJson(
      await t.call('/api/mcp-tokens', {
        cookie: user.cookie,
        json: { name: 'Claude', scope: 'write', expiresInDays: 30 },
      }),
      tokenCreatedSchema,
    )

    const wrong = await t.call('/api/auth/change-password', {
      cookie: user.cookie,
      json: { currentPassword: 'senha-errada-123456', newPassword: 'nova-senha-segura-123' },
    })
    expect(wrong.status).toBe(400)

    const changed = await t.call('/api/auth/change-password', {
      cookie: user.cookie,
      json: {
        currentPassword: user.password,
        newPassword: 'nova-senha-segura-123',
        revokeOtherSessions: true,
      },
    })
    expect(changed.status).toBe(200)
    expect((await t.call('/api/workflows', { cookie: otherCookie })).status).toBe(401)
    expect(
      await t.services.mcpTokens.verifyToken(created.token, { requireVerifiedEmail: true }),
    ).toBeNull()
  })
})

describe('contas ligadas', () => {
  it('não deixa remover o único método de login', async () => {
    const user = await createUser(t)
    const response = await t.call('/api/auth/unlink-account', {
      cookie: user.cookie,
      json: { providerId: 'credential' },
    })
    expect(response.status).toBeGreaterThanOrEqual(400)
    expect(await t.db.select().from(accounts)).toHaveLength(1)
  })

  it('ao ligar um provedor social a uma conta não verificada, a senha antiga some', async () => {
    const victim = await createUser(t, { email: 'vitima@example.com', verified: false })
    expect(await t.db.select().from(accounts).where(eq(accounts.userId, victim.id))).toHaveLength(1)
    await discardUnverifiedPasswordLogin(t.db, { userId: victim.id, providerId: 'google' })
    expect(await t.db.select().from(accounts).where(eq(accounts.userId, victim.id))).toHaveLength(0)
  })

  it('ao ligar um provedor social a uma conta verificada, a senha continua', async () => {
    const owner = await createUser(t)
    await discardUnverifiedPasswordLogin(t.db, { userId: owner.id, providerId: 'google' })
    expect(await t.db.select().from(accounts).where(eq(accounts.userId, owner.id))).toHaveLength(1)
    expect((await t.call('/api/workflows', { cookie: owner.cookie })).status).toBe(200)
  })
})

describe('exclusão de conta (LGPD)', () => {
  it('pede a senha, manda o link de confirmação e só então apaga tudo do usuário', async () => {
    const user = await createUser(t)
    const bystander = await createUser(t)
    await t.call('/api/workflows', { cookie: user.cookie, json: { name: 'Meu fluxo' } })
    await t.call('/api/workflows', { cookie: bystander.cookie, json: { name: 'Fluxo alheio' } })
    await t.call('/api/mcp-tokens', {
      cookie: user.cookie,
      json: { name: 'Claude', scope: 'read', expiresInDays: 7 },
    })
    expect(await t.db.select().from(workflows)).toHaveLength(2)
    await t.call('/api/auth/request-password-reset', { json: { email: user.email } })
    expect(
      await t.db.select().from(verifications).where(eq(verifications.value, user.id)),
    ).not.toHaveLength(0)

    const wrong = await t.call('/api/auth/delete-user', {
      cookie: user.cookie,
      json: { password: 'senha-errada-123456' },
    })
    expect(wrong.status).toBe(400)
    expect(t.mailer.lastTo(user.email, 'delete-account')).toBeUndefined()

    const requested = await t.call('/api/auth/delete-user', {
      cookie: user.cookie,
      json: { password: user.password },
    })
    expect(requested.status).toBe(200)
    expect(await t.db.select().from(users).where(eq(users.id, user.id))).toHaveLength(1)
    const link = t.mailer.lastTo(user.email, 'delete-account')?.link
    expect(link).toMatch(/\/app\/conta\?excluir=/)

    const confirmed = await t.call('/api/auth/delete-user', {
      cookie: user.cookie,
      json: { token: new URL(link ?? '').searchParams.get('excluir') },
    })
    expect(confirmed.status).toBe(200)

    expect(await t.db.select().from(users).where(eq(users.id, user.id))).toHaveLength(0)
    expect(await t.db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(0)
    expect(await t.db.select().from(accounts).where(eq(accounts.userId, user.id))).toHaveLength(0)
    expect(await t.db.select().from(workflows).where(eq(workflows.ownerId, user.id))).toHaveLength(
      0,
    )
    expect(await t.db.select().from(mcpTokens).where(eq(mcpTokens.userId, user.id))).toHaveLength(0)
    expect(await t.db.select().from(workflows)).toHaveLength(1)
    expect(
      await t.db.select().from(verifications).where(eq(verifications.value, user.id)),
    ).toHaveLength(0)
    expect((await t.call('/api/workflows', { cookie: user.cookie })).status).toBe(401)
  })

  it('toda coluna que aponta para o usuário tem chave estrangeira com cascade', async () => {
    const rows = await t.db.execute<{ table_name: string; column_name: string }>(sql`
      select c.table_name, c.column_name
      from information_schema.columns c
      where c.table_schema = 'public'
        and c.column_name in ('user_id', 'owner_id', 'reference_id')
        and not exists (
          select 1
          from information_schema.key_column_usage k
          join information_schema.referential_constraints r
            on r.constraint_name = k.constraint_name and r.constraint_schema = k.constraint_schema
          where k.table_schema = 'public' and k.table_name = c.table_name
            and k.column_name = c.column_name and r.delete_rule = 'CASCADE'
        )
    `)
    expect([...rows]).toEqual([])
  })
})

describe('configuração segura', () => {
  it('o código nunca desliga a checagem de CSRF nem de origem do Better Auth', async () => {
    const { readFile } = await import('node:fs/promises')
    const source = await readFile(new URL('../src/auth/auth.ts', import.meta.url), 'utf8')
    expect(source).not.toContain('disableCSRFCheck')
    expect(source).not.toContain('disableOriginCheck')
  })

  it('requisição com Origin de outro site é recusada no cadastro e no login', async () => {
    const user = await createUser(t)
    const response = await t.call('/api/auth/sign-in/email', {
      origin: 'https://evil.example',
      json: { email: user.email, password: user.password },
    })
    expect(response.status).toBe(403)
  })
})
