import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Hono } from 'hono'
import { createApp } from '../src/app'
import type { AppEnv } from '../src/http/context'
import { createDb } from '../src/db/client'
import { users } from '../src/db/schema'
import { loadEnv, type Env } from '../src/env'
import { createSilentLogger, type Logger } from '../src/logger'
import { createMemoryMailer, type MemoryMailer } from '../src/mail/memoryMailer'
import type { Services } from '../src/services'
import { testDatabaseUrl } from './testDatabase'

export const WEB_ORIGIN = 'http://localhost:5173'
export const TEST_PASSWORD = 'correct-horse-battery'

export interface RequestOptions {
  method?: string
  cookie?: string
  json?: unknown
  text?: string
  headers?: Record<string, string>
  ip?: string
  origin?: string | null
  contentType?: string | null
}

export interface TestUser {
  id: string
  email: string
  password: string
  cookie: string
}

export interface TestApp {
  app: Hono<AppEnv>
  call: (path: string, options?: RequestOptions) => Promise<Response>
  services: Services
  mailer: MemoryMailer
  db: Services['db']
  env: Env
  reset: () => Promise<void>
  close: () => Promise<void>
}

export interface TestAppOptions {
  logger?: Logger
  rateLimit?: boolean
  env?: Record<string, string>
}

export function createTestApp(options: TestAppOptions = {}): TestApp {
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_URL: testDatabaseUrl(),
    BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret-00',
    BETTER_AUTH_URL: WEB_ORIGIN,
    WEB_ORIGIN,
    MAIL_DRIVER: 'memory',
    ...options.env,
  })
  const { db, close } = createDb(env.DATABASE_URL)
  const mailer = createMemoryMailer()
  const { app, services } = createApp({
    env,
    db,
    logger: options.logger ?? createSilentLogger(),
    mailer,
    rateLimitEnabled: options.rateLimit ?? false,
    clientIp: (context) => context.req.header('x-test-ip') ?? 'test-ip',
  })

  async function call(path: string, request: RequestOptions = {}): Promise<Response> {
    const headers = new Headers(request.headers)
    if (request.cookie !== undefined && request.cookie !== '') headers.set('cookie', request.cookie)
    if (request.origin !== null) headers.set('origin', request.origin ?? WEB_ORIGIN)
    if (request.ip !== undefined) headers.set('x-test-ip', request.ip)
    const body = request.json !== undefined ? JSON.stringify(request.json) : request.text
    if (body !== undefined && request.contentType !== null) {
      headers.set('content-type', request.contentType ?? 'application/json')
    }
    if (body !== undefined && !headers.has('content-length')) {
      headers.set('content-length', String(Buffer.byteLength(body)))
    }
    return app.request(path, {
      method: request.method ?? (body === undefined ? 'GET' : 'POST'),
      headers,
      ...(body === undefined ? {} : { body }),
    })
  }

  return {
    app,
    call,
    services,
    mailer,
    db,
    env,
    close,
    reset: async () => {
      mailer.clear()
      await db.execute(
        sql`truncate table users, sessions, accounts, verifications, workflows, projects, mcp_tokens, rate_limits restart identity cascade`,
      )
    },
  }
}

const cookieJar = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0] ?? '')
    .filter((cookie) => !cookie.endsWith('='))
    .join('; ')

export const cookiesOf = cookieJar

let counter = 0

export async function createUser(
  t: TestApp,
  options: { email?: string; password?: string; name?: string; verified?: boolean } = {},
): Promise<TestUser> {
  counter += 1
  const email = options.email ?? `user${counter}@example.com`
  const password = options.password ?? TEST_PASSWORD
  const signUp = await t.call('/api/auth/sign-up/email', {
    json: { name: options.name ?? `Usuário ${counter}`, email, password },
  })
  if (signUp.status !== 200) throw new Error(`Cadastro falhou: ${signUp.status}`)
  const [row] = await t.db.select({ id: users.id }).from(users).where(eq(users.email, email))
  if (row === undefined) throw new Error('Usuário não foi gravado.')
  if (options.verified === false) return { id: row.id, email, password, cookie: '' }
  await t.db.update(users).set({ emailVerified: true }).where(eq(users.id, row.id))
  const signIn = await t.call('/api/auth/sign-in/email', { json: { email, password } })
  if (signIn.status !== 200) throw new Error(`Login falhou: ${signIn.status}`)
  return { id: row.id, email, password, cookie: cookieJar(signIn) }
}

export async function readJson<S extends z.ZodType>(
  response: Response,
  schema: S,
): Promise<z.output<S>> {
  return schema.parse(await response.json())
}

export const problemSchema = z.looseObject({
  type: z.string(),
  title: z.string(),
  status: z.number(),
  detail: z.string(),
  code: z.string(),
  requestId: z.string(),
  errors: z
    .array(z.looseObject({ field: z.string(), code: z.string(), message: z.string() }))
    .optional(),
  current: z
    .looseObject({ revision: z.number(), updatedAt: z.string(), lastEditSource: z.string() })
    .optional(),
})

export const summarySchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  agentCount: z.number(),
  skillCount: z.number(),
  linkCount: z.number(),
  delegationCount: z.number(),
  revision: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastEditSource: z.string(),
  thumbnail: z.looseObject({ nodes: z.array(z.unknown()), edges: z.array(z.unknown()) }).nullable(),
  projectId: z.string().nullable(),
})

export const detailSchema = z.looseObject({
  id: z.string(),
  revision: z.number(),
  updatedAt: z.string(),
  document: z.record(z.string(), z.unknown()),
  migratedFrom: z.number().optional(),
})

export const listSchema = z.looseObject({
  items: z.array(summarySchema),
  total: z.number(),
  limit: z.number(),
  offset: z.number(),
})

export const saveResultSchema = z.looseObject({
  revision: z.number(),
  updatedAt: z.string(),
  summary: summarySchema,
})

export const tokenItemSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  prefix: z.string(),
  scope: z.enum(['read', 'write']),
  createdAt: z.string(),
  expiresAt: z.string(),
  lastUsedAt: z.string().nullable(),
  lastUsedClient: z.string().nullable(),
})

export const tokenCreatedSchema = z.looseObject({ token: z.string(), item: tokenItemSchema })

export async function createWorkflow(
  t: TestApp,
  user: TestUser,
  json: { name?: string; example?: boolean; projectId?: string | null } = {},
): Promise<z.output<typeof detailSchema>> {
  const response = await t.call('/api/workflows', { cookie: user.cookie, json })
  if (response.status !== 201) throw new Error(`Criar workflow falhou: ${response.status}`)
  return readJson(response, detailSchema)
}
