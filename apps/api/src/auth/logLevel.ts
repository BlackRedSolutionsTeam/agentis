import type { Logger } from '../logger'

const CLIENT_MISTAKE =
  /^(Invalid callbackURL|Invalid origin|Provider not found|Failed to parse state)/i

export function logAuthMessage(logger: Logger, message: string): void {
  const fields = { detail: message.slice(0, 200) }
  if (CLIENT_MISTAKE.test(message)) logger.warn('auth', fields)
  else logger.error('auth', fields)
}
