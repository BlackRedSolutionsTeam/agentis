import { z } from 'zod'

const DEV_SECRET_PREFIX = 'dev-only'

const booleanFlag = z.stringbool()

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    DATABASE_URL: z.string().min(1),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    API_HOST: z.string().min(1).default('127.0.0.1'),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    WEB_ORIGIN: z.url(),
    MCP_PUBLIC_URL: z.url().default('http://localhost:3000/api/mcp'),
    MCP_ALLOWED_HOSTS: z.string().default('localhost:3000,127.0.0.1:3000'),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    GITHUB_CLIENT_ID: z.string().optional(),
    GITHUB_CLIENT_SECRET: z.string().optional(),
    MAIL_DRIVER: z.enum(['console', 'memory', 'none']).default('console'),
    REQUIRE_EMAIL_VERIFICATION: booleanFlag.default(true),
    CHECK_PWNED_PASSWORDS: booleanFlag.optional(),
    TRUSTED_IP_HEADER: z.string().optional(),
    TURNSTILE_SITE_KEY: z.string().optional(),
    TURNSTILE_SECRET_KEY: z.string().optional(),
  })
  .superRefine((env, context) => {
    if ((env.TURNSTILE_SITE_KEY === undefined) !== (env.TURNSTILE_SECRET_KEY === undefined)) {
      context.addIssue({
        code: 'custom',
        path: ['TURNSTILE_SECRET_KEY'],
        message: 'o Turnstile precisa das duas chaves (TURNSTILE_SITE_KEY e TURNSTILE_SECRET_KEY)',
      })
    }
    if (env.NODE_ENV !== 'production') return
    if (env.MAIL_DRIVER === 'console') {
      context.addIssue({
        code: 'custom',
        path: ['MAIL_DRIVER'],
        message: 'o envio de e-mail de mentira (console) não pode ser usado em produção',
      })
    }
    if (env.MAIL_DRIVER === 'none' && env.REQUIRE_EMAIL_VERIFICATION) {
      context.addIssue({
        code: 'custom',
        path: ['MAIL_DRIVER'],
        message: 'sem envio de e-mail (none) exige REQUIRE_EMAIL_VERIFICATION=false',
      })
    }
    if (env.BETTER_AUTH_SECRET.startsWith(DEV_SECRET_PREFIX)) {
      context.addIssue({
        code: 'custom',
        path: ['BETTER_AUTH_SECRET'],
        message: 'o segredo de desenvolvimento não pode ser usado em produção',
      })
    }
  })

export type Env = z.infer<typeof envSchema>

export interface SocialCredentials {
  clientId: string
  clientSecret: string
}

export function socialCredentials(
  env: Env,
  provider: 'google' | 'github',
): SocialCredentials | null {
  const clientId = provider === 'google' ? env.GOOGLE_CLIENT_ID : env.GITHUB_CLIENT_ID
  const clientSecret = provider === 'google' ? env.GOOGLE_CLIENT_SECRET : env.GITHUB_CLIENT_SECRET
  return clientId !== undefined && clientSecret !== undefined ? { clientId, clientSecret } : null
}

export interface TurnstileKeys {
  siteKey: string
  secretKey: string
}

export function turnstileKeys(env: Env): TurnstileKeys | null {
  const siteKey = env.TURNSTILE_SITE_KEY
  const secretKey = env.TURNSTILE_SECRET_KEY
  return siteKey !== undefined && secretKey !== undefined ? { siteKey, secretKey } : null
}

const LOOPBACK_TWINS: Record<string, string> = {
  localhost: '127.0.0.1',
  '127.0.0.1': 'localhost',
}

export function allowedWebOrigins(env: Env): string[] {
  const origins = [env.WEB_ORIGIN]
  if (env.NODE_ENV === 'production') return origins
  const url = new URL(env.WEB_ORIGIN)
  const twin = LOOPBACK_TWINS[url.hostname]
  if (twin === undefined) return origins
  url.hostname = twin
  return [...origins, url.origin]
}

export function allowedMcpHosts(env: Env): string[] {
  const configured = env.MCP_ALLOWED_HOSTS.split(',')
    .map((host) => host.trim())
    .filter((host) => host !== '')
  if (configured.length === 0) return configured
  const webHosts = allowedWebOrigins(env).map((origin) => new URL(origin).host)
  return [...new Set([...configured, ...webHosts])]
}

function withoutEmptyValues(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''))
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(withoutEmptyValues(source))
  if (parsed.success) return parsed.data
  const problems = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ')
  throw new Error(
    `Variáveis de ambiente inválidas (${problems}). Copie .env.example para .env e gere o segredo com: openssl rand -base64 32.`,
  )
}
