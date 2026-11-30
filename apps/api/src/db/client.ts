import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

export function createDb(url: string) {
  const client = postgres(url, { max: 10, onnotice: () => undefined })
  return { db: drizzle(client), close: () => client.end() }
}

export type Database = ReturnType<typeof createDb>['db']
