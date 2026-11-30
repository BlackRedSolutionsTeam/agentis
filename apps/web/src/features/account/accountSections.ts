export const ACCOUNT_SECTIONS = [
  'perfil',
  'seguranca',
  'conexoes',
  'sessoes',
  'ia',
  'perigo',
] as const
export type AccountSection = (typeof ACCOUNT_SECTIONS)[number]

export function sectionFrom(param: string | undefined): AccountSection | null {
  if (param === undefined) return 'perfil'
  return ACCOUNT_SECTIONS.find((section) => section === param) ?? null
}
