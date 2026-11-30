export const TOKEN_NAME_MAX = 60

export function validateTokenName(value: string): string | null {
  const name = value.trim()
  if (name === '') return 'Dê um nome ao token.'
  return name.length > TOKEN_NAME_MAX ? `Use até ${TOKEN_NAME_MAX} caracteres.` : null
}
