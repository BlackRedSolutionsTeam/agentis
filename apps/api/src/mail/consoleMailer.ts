import type { Logger } from '../logger'
import type { Mailer } from './mailer'

export function createConsoleMailer(logger: Logger): Mailer {
  return {
    send: (message) => {
      const lines = [
        `[dev-mail] Para: ${message.to}`,
        `[dev-mail] Assunto: ${message.subject}`,
        message.link === undefined ? message.text : `[dev-mail] Link: ${message.link}`,
      ]
      logger.devOutput(lines.join('\n'))
      return Promise.resolve()
    },
  }
}
