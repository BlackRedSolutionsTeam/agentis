import { createDb } from '../db/client'
import { loadEnv } from '../env'
import { createSilentLogger } from '../logger'
import { createMemoryMailer } from '../mail/memoryMailer'
import { createAuth } from './auth'

const env = loadEnv({
  NODE_ENV: 'development',
  DATABASE_URL: 'postgres://agentis:agentis@127.0.0.1:5432/agentis',
  BETTER_AUTH_SECRET: 'dev-only-schema-generation-secret-000000',
  BETTER_AUTH_URL: 'http://localhost:5173',
  WEB_ORIGIN: 'http://localhost:5173',
})

export const auth = createAuth({
  env,
  db: createDb(env.DATABASE_URL).db,
  mailer: createMemoryMailer(),
  logger: createSilentLogger(),
  rateLimiter: null,
  onPasswordChanged: () => Promise.resolve(),
  onUserDeleted: () => Promise.resolve(),
})
