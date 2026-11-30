export type SocialProvider = 'google' | 'github'

const CLIENT_ID_VARIABLE: Record<SocialProvider, string> = {
  google: 'GOOGLE_CLIENT_ID',
  github: 'GITHUB_CLIENT_ID',
}

export function providerHint(provider: SocialProvider): string {
  return `Ative com ${CLIENT_ID_VARIABLE[provider]} no .env`
}
