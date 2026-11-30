import { loadEnv } from '../env'
import { createLogger } from '../logger'
import { createDb } from './client'
import { runMigrations } from './runMigrations'

const env = loadEnv()
const { db, close } = createDb(env.DATABASE_URL)
try {
  await runMigrations(db, createLogger(env.LOG_LEVEL))
} finally {
  await close()
}
