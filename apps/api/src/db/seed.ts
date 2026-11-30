import { eq } from 'drizzle-orm'
import { createAuth } from '../auth/auth'
import { loadEnv } from '../env'
import { createLogger } from '../logger'
import { createMemoryMailer } from '../mail/memoryMailer'
import { createDb } from './client'
import { users, workflows } from './schema'
import { TEAM_EXAMPLE_NAME, buildTeamExample } from './teamExample'
import { createWorkflowService } from '../workflows/service'
import { createWorkflowEvents } from '../workflows/events'

export const DEMO_EMAIL = 'demo@agentis.test'
export const DEMO_PASSWORD = 'agentis-demo'
const EXAMPLE_REVIEW_NAME = 'Exemplo: revisão de código'

const env = loadEnv()
if (env.NODE_ENV === 'production') throw new Error('db:seed é proibido em produção.')

const logger = createLogger(env.LOG_LEVEL)
const { db, close } = createDb(env.DATABASE_URL)

async function ensureDemoUser(): Promise<string> {
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, DEMO_EMAIL))
  const found = existing[0]
  if (found !== undefined) return found.id
  const auth = createAuth({
    env: { ...env, REQUIRE_EMAIL_VERIFICATION: false },
    db,
    mailer: createMemoryMailer(),
    logger,
    rateLimiter: null,
    onPasswordChanged: () => Promise.resolve(),
    onUserDeleted: () => Promise.resolve(),
  })
  const created = await auth.api.signUpEmail({
    body: { name: 'Usuário Demo', email: DEMO_EMAIL, password: DEMO_PASSWORD },
  })
  await db.update(users).set({ emailVerified: true }).where(eq(users.id, created.user.id))
  return created.user.id
}

async function ensureWorkflows(userId: string): Promise<void> {
  const service = createWorkflowService({ db, events: createWorkflowEvents() })
  const names = new Set(
    (
      await db.select({ name: workflows.name }).from(workflows).where(eq(workflows.ownerId, userId))
    ).map((row) => row.name),
  )
  if (!names.has(EXAMPLE_REVIEW_NAME)) {
    await service.create(userId, { name: EXAMPLE_REVIEW_NAME, example: true })
  }
  if (!names.has(TEAM_EXAMPLE_NAME)) await service.createFromWorkspace(userId, buildTeamExample())
}

try {
  const userId = await ensureDemoUser()
  await ensureWorkflows(userId)
  logger.info('Seed concluído', { demoUser: DEMO_EMAIL })
} finally {
  await close()
}
