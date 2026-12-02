import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import type { Logger } from '../logger'
import type { Database } from './client'

const MIGRATION_FOLDER_CANDIDATES = ['../../drizzle', '../drizzle']

function findMigrationsFolder(): string | undefined {
  return MIGRATION_FOLDER_CANDIDATES.map((relative) =>
    fileURLToPath(new URL(relative, import.meta.url)),
  ).find((folder) => existsSync(`${folder}/meta/_journal.json`))
}

export async function runMigrations(db: Database, logger: Logger): Promise<void> {
  const migrationsFolder = findMigrationsFolder()
  if (migrationsFolder === undefined) {
    logger.info('Nenhuma migration para aplicar')
    return
  }
  await migrate(db, { migrationsFolder })
  logger.info('Migrations aplicadas')
}
