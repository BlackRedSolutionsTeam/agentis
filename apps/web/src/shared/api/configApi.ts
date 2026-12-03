import { apiJson } from './http'
import { configSchema, type AppConfig } from './contract'

export const configApi = {
  get: (): Promise<AppConfig> => apiJson('/api/config', configSchema),
}

export const FALLBACK_CONFIG: AppConfig = {
  providers: { google: false, github: false },
  mcpUrl: '',
  emailVerificationRequired: false,
  password: { minLength: 8, maxLength: 128 },
  captchaSiteKey: null,
}
