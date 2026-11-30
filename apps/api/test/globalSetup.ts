import postgres from 'postgres'
import { createDb } from '../src/db/client'
import { runMigrations } from '../src/db/runMigrations'
import { createSilentLogger } from '../src/logger'
import { adminDatabaseUrl, testDatabaseName, testDatabaseUrl } from './testDatabase'

export default async function setup(): Promise<void> {
  const name = testDatabaseName()
  const admin = postgres(adminDatabaseUrl(), { max: 1, onnotice: () => undefined })
  try {
    await admin.unsafe(`drop database if exists ${name} with (force)`)
    await admin.unsafe(`create database ${name}`)
  } finally {
    await admin.end()
  }
  const { db, close } = createDb(testDatabaseUrl())
  try {
    await runMigrations(db, createSilentLogger())
  } finally {
    await close()
  }
}
