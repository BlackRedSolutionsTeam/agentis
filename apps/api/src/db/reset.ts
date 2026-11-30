import { sql } from 'drizzle-orm'
import { loadEnv } from '../env'
import { createLogger } from '../logger'
import { createDb } from './client'
import { runMigrations } from './runMigrations'

const env = loadEnv()
if (env.NODE_ENV === 'production') throw new Error('db:reset é proibido em produção.')

const logger = createLogger(env.LOG_LEVEL)
const { db, close } = createDb(env.DATABASE_URL)
try {
  await db.execute(sql`drop schema if exists public cascade`)
  await db.execute(sql`drop schema if exists drizzle cascade`)
  await db.execute(sql`create schema public`)
  logger.info('Schemas recriados')
  await runMigrations(db, logger)
} finally {
  await close()
}
