export interface PasswordPolicy {
  minLength: number
  maxLength: number
}

export const DEFAULT_POLICY: PasswordPolicy = { minLength: 8, maxLength: 128 }

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function validateEmail(value: string): string | null {
  const email = value.trim()
  if (email === '') return 'Informe seu e-mail.'
  return EMAIL_PATTERN.test(email) ? null : 'Esse e-mail não parece válido.'
}

export function validateName(value: string): string | null {
  const name = value.trim()
  if (name === '') return 'Informe seu nome.'
  return name.length > 80 ? 'Use até 80 caracteres.' : null
}

export function validateNewPassword(
  value: string,
  policy: PasswordPolicy = DEFAULT_POLICY,
): string | null {
  if (value === '') return 'Crie uma senha.'
  if (value.length < policy.minLength) return `Use pelo menos ${policy.minLength} caracteres.`
  if (value.length > policy.maxLength) return `Use até ${policy.maxLength} caracteres.`
  return null
}

export function validateCurrentPassword(value: string): string | null {
  return value === '' ? 'Informe sua senha.' : null
}

export function validateConfirmation(password: string, confirmation: string): string | null {
  if (confirmation === '') return 'Repita a senha.'
  return password === confirmation ? null : 'As senhas não são iguais.'
}

export type StrengthScore = 0 | 1 | 2 | 3 | 4

export function passwordStrength(
  value: string,
  policy: PasswordPolicy = DEFAULT_POLICY,
): StrengthScore {
  if (value === '') return 0
  let score = 0
  if (value.length >= policy.minLength) score += 1
  if (value.length >= policy.minLength + 4) score += 1
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) =>
    pattern.test(value),
  ).length
  if (classes >= 2) score += 1
  if (classes >= 3 && value.length >= policy.minLength + 2) score += 1
  if (value.length < policy.minLength) score = Math.min(score, 1)
  return Math.min(score, 4) as StrengthScore
}

export interface Requirement {
  id: string
  label: string
  met: boolean
}

export function passwordRequirements(
  value: string,
  policy: PasswordPolicy = DEFAULT_POLICY,
): Requirement[] {
  return [
    {
      id: 'length',
      label: `${policy.minLength}+ caracteres`,
      met: value.length >= policy.minLength,
    },
    {
      id: 'mix',
      label: 'Letras e números ou símbolos',
      met: /[A-Za-z]/.test(value) && /[^A-Za-z]/.test(value),
    },
  ]
}

export function nextPath(raw: string | null): string {
  if (raw === null || !raw.startsWith('/app') || raw.startsWith('//')) return '/app'
  return raw
}
