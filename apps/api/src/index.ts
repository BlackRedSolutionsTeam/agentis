import { serve } from '@hono/node-server'
import { createApp } from './app'
import { createDb } from './db/client'
import { loadEnv } from './env'
import { createLogger } from './logger'
import { createConsoleMailer } from './mail/consoleMailer'
import { createDisabledMailer } from './mail/disabledMailer'
import { purgeExpiredRateLimits } from './security/rateLimit'

const env = loadEnv()
const logger = createLogger(env.LOG_LEVEL)
const { db, close } = createDb(env.DATABASE_URL)

if (env.MAIL_DRIVER === 'memory') throw new Error('MAIL_DRIVER=memory só existe nos testes.')
const mailer =
  env.MAIL_DRIVER === 'none' ? createDisabledMailer(logger) : createConsoleMailer(logger)

const { app, services } = createApp({
  env,
  db,
  logger,
  mailer,
  rateLimitEnabled: true,
})

async function housekeeping(): Promise<void> {
  try {
    await services.workflows.purgeExpired()
    await purgeExpiredRateLimits(db)
  } catch (error) {
    logger.error('Falha na limpeza periódica', {
      name: error instanceof Error ? error.name : typeof error,
    })
  }
}

await housekeeping()
const housekeepingTimer = setInterval(() => void housekeeping(), 10 * 60 * 1000)
housekeepingTimer.unref()

const server = serve({ fetch: app.fetch, port: env.API_PORT, hostname: env.API_HOST }, (info) => {
  logger.info('API no ar', { port: info.port })
})

function shutdown(signal: string): void {
  logger.info('Encerrando a API', { signal })
  server.close(() => {
    void close().then(() => {
      process.exit(0)
    })
  })
  if ('closeAllConnections' in server) server.closeAllConnections()
}

process.on('SIGINT', () => {
  shutdown('SIGINT')
})
process.on('SIGTERM', () => {
  shutdown('SIGTERM')
})
