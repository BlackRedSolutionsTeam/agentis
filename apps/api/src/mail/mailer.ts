export type MailKind = 'verify-email' | 'reset-password' | 'existing-account' | 'delete-account'

export interface MailMessage {
  kind: MailKind
  to: string
  subject: string
  text: string
  link?: string
}

export interface Mailer {
  send: (message: MailMessage) => Promise<void>
}
