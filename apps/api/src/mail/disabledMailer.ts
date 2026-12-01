import type { Logger } from '../logger'
import type { Mailer } from './mailer'

export function createDisabledMailer(logger: Logger): Mailer {
  return {
    send: (message) => {
      logger.warn('E-mail não enviado: envio desativado (MAIL_DRIVER=none)', { kind: message.kind })
      return Promise.resolve()
    },
  }
}
