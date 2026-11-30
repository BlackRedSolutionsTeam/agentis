import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import type { Logger } from '../logger'
import type { Database } from './client'

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url))

export async function runMigrations(db: Database, logger: Logger): Promise<void> {
  if (!existsSync(`${migrationsFolder}/meta/_journal.json`)) {
    logger.info('Nenhuma migration para aplicar')
    return
  }
  await migrate(db, { migrationsFolder })
  logger.info('Migrations aplicadas')
}
