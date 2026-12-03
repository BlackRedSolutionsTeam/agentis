import { Hono } from 'hono'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../auth/policy'
import { API_LIMITS, type PublicConfig } from '../contract'
import { socialCredentials, turnstileKeys, type Env } from '../env'

export function configRoutes(env: Env): Hono {
  const app = new Hono()
  app.get('/', (context) => {
    const config: PublicConfig = {
      providers: {
        google: socialCredentials(env, 'google') !== null,
        github: socialCredentials(env, 'github') !== null,
      },
      mcpUrl: env.MCP_PUBLIC_URL,
      limits: {
        storageBytesPerUser: API_LIMITS.storageBytesPerUser,
        workflowsPerUser: API_LIMITS.workflowsPerUser,
      },
      emailVerificationRequired: env.REQUIRE_EMAIL_VERIFICATION,
      password: { minLength: PASSWORD_MIN_LENGTH, maxLength: PASSWORD_MAX_LENGTH },
      captchaSiteKey: turnstileKeys(env)?.siteKey ?? null,
    }
    return context.json(config)
  })
  return app
}
