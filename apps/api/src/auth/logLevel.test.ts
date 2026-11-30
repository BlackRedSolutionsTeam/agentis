import { describe, expect, it } from 'vitest'
import type { Logger } from '../logger'
import { logAuthMessage } from './logLevel'

function recorder() {
  const calls: string[] = []
  const logger: Logger = {
    debug: () => undefined,
    info: () => undefined,
    warn: () => {
      calls.push('warn')
    },
    error: () => {
      calls.push('error')
    },
    devOutput: () => undefined,
  }
  return { calls, logger }
}

describe('nível dos logs do Better Auth', () => {
  it.each([
    'Invalid callbackURL: https://evil.com',
    'Provider not found. Make sure to add the provider in your auth config',
    'Failed to parse state',
  ])('%s é erro do cliente e sai como warn', (message) => {
    const { calls, logger } = recorder()
    logAuthMessage(logger, message)
    expect(calls).toEqual(['warn'])
  })

  it('falha interna continua como error', () => {
    const { calls, logger } = recorder()
    logAuthMessage(logger, 'Failed to create session: connection refused')
    expect(calls).toEqual(['error'])
  })
})
