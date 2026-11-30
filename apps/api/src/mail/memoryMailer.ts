import type { MailMessage, Mailer } from './mailer'

export interface MemoryMailer extends Mailer {
  outbox: MailMessage[]
  clear: () => void
  lastTo: (to: string, kind: MailMessage['kind']) => MailMessage | undefined
}

export function createMemoryMailer(): MemoryMailer {
  const outbox: MailMessage[] = []
  return {
    outbox,
    send: (message) => {
      outbox.push(message)
      return Promise.resolve()
    },
    clear: () => {
      outbox.length = 0
    },
    lastTo: (to, kind) => outbox.findLast((message) => message.to === to && message.kind === kind),
  }
}
