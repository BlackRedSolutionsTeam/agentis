import type { MailMessage } from './mailer'

interface Recipient {
  email: string
  name: string
}

function greeting(name: string): string {
  return name.trim() === '' ? 'Olá,' : `Olá, ${name.trim()},`
}

export function verifyEmailMessage(to: Recipient, link: string): MailMessage {
  return {
    kind: 'verify-email',
    to: to.email,
    subject: 'Confirme seu e-mail no Agentis',
    link,
    text: `${greeting(to.name)}\n\nConfirme seu e-mail para ativar a conta (o link vale por 1 hora):\n${link}\n\nSe você não criou uma conta no Agentis, ignore esta mensagem.`,
  }
}

export function resetPasswordMessage(to: Recipient, link: string): MailMessage {
  return {
    kind: 'reset-password',
    to: to.email,
    subject: 'Redefinir a senha do Agentis',
    link,
    text: `${greeting(to.name)}\n\nPara escolher uma nova senha, abra o link (vale por 30 minutos):\n${link}\n\nSe você não pediu a troca, ignore esta mensagem: sua senha continua a mesma.`,
  }
}

export function existingAccountMessage(to: Recipient, resetLink: string): MailMessage {
  return {
    kind: 'existing-account',
    to: to.email,
    subject: 'Alguém tentou criar uma conta com o seu e-mail',
    link: resetLink,
    text: `${greeting(to.name)}\n\nAlguém tentou criar uma conta no Agentis com este e-mail, que já tem cadastro. Se foi você, entre normalmente ou redefina a senha:\n${resetLink}\n\nSe não foi você, nada precisa ser feito.`,
  }
}

export function deleteAccountMessage(to: Recipient, link: string): MailMessage {
  return {
    kind: 'delete-account',
    to: to.email,
    subject: 'Confirme a exclusão da sua conta no Agentis',
    link,
    text: `${greeting(to.name)}\n\nPara excluir a conta e todos os seus workflows de forma definitiva, abra o link:\n${link}\n\nSe você não pediu a exclusão, ignore esta mensagem e troque sua senha.`,
  }
}
