import { and, eq, isNull } from 'drizzle-orm'
import { createAuth } from '../auth/auth'
import { loadEnv } from '../env'
import { createLogger } from '../logger'
import { createMemoryMailer } from '../mail/memoryMailer'
import { createDb } from './client'
import { projects, users, workflows } from './schema'
import { TEAM_EXAMPLE_NAME, buildTeamExample } from './teamExample'
import { createWorkflowService } from '../workflows/service'
import { createWorkflowEvents } from '../workflows/events'
import { createProjectService } from '../projects/service'

export const DEMO_EMAIL = 'demo@agentis.test'
export const DEMO_PASSWORD = 'agentis-demo'
const EXAMPLE_REVIEW_NAME = 'Exemplo: revisão de código'
const EXAMPLES_PROJECT_NAME = 'Exemplos'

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

async function ensureExamplesProject(userId: string): Promise<string> {
  const [found] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.ownerId, userId),
        eq(projects.name, EXAMPLES_PROJECT_NAME),
        isNull(projects.deletedAt),
      ),
    )
  if (found !== undefined) return found.id
  return (await createProjectService({ db }).create(userId, { name: EXAMPLES_PROJECT_NAME })).id
}

async function ensureWorkflows(userId: string, projectId: string): Promise<void> {
  const service = createWorkflowService({ db, events: createWorkflowEvents() })
  const rows = await db
    .select({ id: workflows.id, name: workflows.name, projectId: workflows.projectId })
    .from(workflows)
    .where(and(eq(workflows.ownerId, userId), isNull(workflows.deletedAt)))
  if (!rows.some((row) => row.name === EXAMPLE_REVIEW_NAME)) {
    await service.create(userId, { name: EXAMPLE_REVIEW_NAME, example: true })
  }
  const team = rows.find((row) => row.name === TEAM_EXAMPLE_NAME)
  if (team === undefined) {
    await service.createFromWorkspace(userId, buildTeamExample(), 'web', { projectId })
  } else if (team.projectId === null) {
    await service.move(userId, [team.id], projectId)
  }
}

try {
  const userId = await ensureDemoUser()
  await ensureWorkflows(userId, await ensureExamplesProject(userId))
  logger.info('Seed concluído', { demoUser: DEMO_EMAIL })
} finally {
  await close()
}
