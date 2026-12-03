import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { captcha, haveIBeenPwned } from 'better-auth/plugins'
import { eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as schema from '../db/schema'
import { allowedWebOrigins, socialCredentials, turnstileKeys, type Env } from '../env'
import type { Logger } from '../logger'
import type { Mailer } from '../mail/mailer'
import {
  deleteAccountMessage,
  existingAccountMessage,
  resetPasswordMessage,
  verifyEmailMessage,
} from '../mail/templates'
import { CLIENT_IP_HEADER } from '../security/clientIp'
import type { RateLimiter } from '../security/rateLimit'
import { discardUnverifiedPasswordLogin } from './accountHooks'
import { logAuthMessage } from './logLevel'
import {
  AUTH_RATE_RULES,
  CAPTCHA_ENDPOINTS,
  DELETE_ACCOUNT_TTL_SECONDS,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  RESET_PASSWORD_TTL_SECONDS,
  SESSION_FRESH_AGE_SECONDS,
  SESSION_MAX_AGE_SECONDS,
  SESSION_UPDATE_AGE_SECONDS,
  VERIFY_EMAIL_TTL_SECONDS,
} from './policy'

export interface AuthDeps {
  env: Env
  db: Database
  mailer: Mailer
  logger: Logger
  rateLimiter: RateLimiter | null
  onPasswordChanged: (userId: string) => Promise<void>
  onUserDeleted: (userId: string) => Promise<void>
  onUserDeleting?: (userId: string) => Promise<void>
}

function socialProviders(env: Env) {
  const google = socialCredentials(env, 'google')
  const github = socialCredentials(env, 'github')
  return {
    ...(google === null ? {} : { google: { ...google, scope: ['openid', 'email', 'profile'] } }),
    ...(github === null ? {} : { github: { ...github, scope: ['user:email'] } }),
  }
}

function webLink(env: Env, path: string, token: string, param = 'token'): string {
  const url = new URL(path, env.WEB_ORIGIN)
  url.searchParams.set(param, token)
  return url.toString()
}

function captchaPlugins(env: Env) {
  const keys = turnstileKeys(env)
  if (keys === null) return []
  return [
    captcha({
      provider: 'cloudflare-turnstile',
      secretKey: keys.secretKey,
      endpoints: [...CAPTCHA_ENDPOINTS],
      ...(env.NODE_ENV === 'production'
        ? { allowedHostnames: [new URL(env.WEB_ORIGIN).hostname] }
        : {}),
    }),
  ]
}

export function createAuth(deps: AuthDeps) {
  const { env, db, mailer } = deps
  const secureCookies = env.NODE_ENV === 'production' || env.BETTER_AUTH_URL.startsWith('https:')
  return betterAuth({
    appName: 'Agentis',
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: allowedWebOrigins(env),
    logger: {
      level: 'error',
      log: (_level, message) => {
        logAuthMessage(deps.logger, message)
      },
    },
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      requireEmailVerification: env.REQUIRE_EMAIL_VERIFICATION,
      resetPasswordTokenExpiresIn: RESET_PASSWORD_TTL_SECONDS,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        await mailer.send(resetPasswordMessage(user, webLink(env, '/redefinir-senha', token)))
      },
      onExistingUserSignUp: async ({ user }) => {
        await mailer.send(
          existingAccountMessage(user, new URL('/esqueci-senha', env.WEB_ORIGIN).toString()),
        )
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: VERIFY_EMAIL_TTL_SECONDS,
      sendVerificationEmail: async ({ user, token }) => {
        await mailer.send(verifyEmailMessage(user, webLink(env, '/verificar-email', token)))
      },
    },
    verification: { modelName: 'verifications', storeIdentifier: 'hashed' },
    socialProviders: socialProviders(env),
    account: {
      modelName: 'accounts',
      accountLinking: {
        enabled: true,
        trustedProviders: [],
        allowDifferentEmails: false,
        allowUnlinkingAll: false,
      },
    },
    user: {
      modelName: 'users',
      deleteUser: {
        enabled: true,
        deleteTokenExpiresIn: DELETE_ACCOUNT_TTL_SECONDS,
        sendDeleteAccountVerification: async ({ user, token }) => {
          await mailer.send(
            deleteAccountMessage(user, webLink(env, '/app/conta', token, 'excluir')),
          )
        },
        beforeDelete: async (user) => {
          await deps.onUserDeleting?.(user.id)
        },
        afterDelete: async (user) => {
          await deps.onUserDeleted(user.id)
          await db.delete(schema.verifications).where(eq(schema.verifications.value, user.id))
        },
      },
    },
    session: {
      modelName: 'sessions',
      expiresIn: SESSION_MAX_AGE_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
      freshAge: SESSION_FRESH_AGE_SECONDS,
      cookieCache: { enabled: false },
    },
    advanced: {
      cookiePrefix: 'agentis',
      useSecureCookies: secureCookies,
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    rateLimit: {
      enabled: deps.rateLimiter !== null,
      window: 60,
      max: 100,
      customRules: { ...AUTH_RATE_RULES, '/get-session': false },
      ...(deps.rateLimiter === null ? {} : { customStorage: deps.rateLimiter }),
    },
    databaseHooks: {
      account: {
        create: {
          before: async (account) => {
            await discardUnverifiedPasswordLogin(db, account)
          },
        },
        update: {
          after: async (account) => {
            if (account.providerId === 'credential') await deps.onPasswordChanged(account.userId)
          },
        },
      },
    },
    plugins: [
      haveIBeenPwned({
        enabled: env.CHECK_PWNED_PASSWORDS ?? env.NODE_ENV === 'production',
      }),
      ...captchaPlugins(env),
    ],
  })
}

export type Auth = ReturnType<typeof createAuth>
