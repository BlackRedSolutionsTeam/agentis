import { APP_INFO } from '@agentis/core'
import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { createAuth } from './auth/auth'
import { authEmailLimits } from './auth/emailLimits'
import { createUserResolver, requireUser } from './auth/requireUser'
import { communityRoutes, workflowCommunityRoutes } from './community/routes'
import { configRoutes } from './config/routes'
import { API_LIMITS } from './contract'
import { allowedWebOrigins } from './env'
import type { AppEnv, SessionUser } from './http/context'
import { createErrorHandler, createNotFoundHandler } from './http/errors'
import { parseJsonText } from './http/validate'
import { liveRoutes } from './live/routes'
import { mcpRoutes } from './mcp/route'
import { mcpTokenRoutes } from './mcp-tokens/routes'
import { mcpDownloadRoutes } from './mcp-downloads/routes'
import { mcpUploadRoutes } from './mcp-uploads/routes'
import { projectRoutes } from './projects/routes'
import { CLIENT_IP_HEADER } from './security/clientIp'
import { limitBy, mutationGuard, sizeLimit } from './security/guards'
import { createServices, type AppDeps, type Services } from './services'
import { workflowRoutes } from './workflows/routes'

const API_RULE = { window: 60, max: 300 }

async function emailOf(request: Request): Promise<string | null> {
  try {
    return readEmail(parseJsonText(await request.clone().text()))
  } catch {
    return null
  }
}

function readEmail(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || !('email' in body)) return null
  return typeof body.email === 'string' && body.email !== '' ? body.email : null
}

const noStore: MiddlewareHandler<AppEnv> = async (context, next) => {
  await next()
  context.header('cache-control', 'no-store')
}

export interface CreatedApp {
  app: Hono<AppEnv>
  services: Services
}

export function createApp(deps: AppDeps): CreatedApp {
  const services = createServices(deps)
  const { env, logger, limiter, events } = services
  const auth = createAuth({
    env,
    db: services.db,
    mailer: services.mailer,
    logger,
    rateLimiter: services.authLimiter,
    onPasswordChanged: (userId) => services.mcpTokens.revokeAll(userId),
    onUserDeleting: (userId) => services.community.forgetUser(userId),
    onUserDeleted: (userId) => {
      events.closeUser(userId)
      services.liveDemo.stopUser(userId)
      services.live.closeUser(userId)
      return Promise.resolve()
    },
  })
  const resolveUser = createUserResolver(auth)
  const guarded = [
    mutationGuard(allowedWebOrigins(env)),
    requireUser(resolveUser),
    limitBy(limiter, 'api', API_RULE, (context) => context.var.user.id),
  ]

  const app = new Hono<AppEnv>().basePath('/api')

  app.use('*', async (context, next) => {
    const requestId = crypto.randomUUID()
    context.set('requestId', requestId)
    const startedAt = performance.now()
    await next()
    const user: SessionUser | undefined = context.get('user')
    logger.info('request', {
      requestId,
      method: context.req.method,
      path: redactSecrets(context.req.path),
      status: context.res.status,
      ms: Math.round(performance.now() - startedAt),
      ...(user === undefined ? {} : { userId: user.id }),
    })
  })
  app.use(
    '*',
    secureHeaders({
      crossOriginOpenerPolicy: 'same-origin',
      referrerPolicy: 'strict-origin-when-cross-origin',
      contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      strictTransportSecurity:
        env.NODE_ENV === 'production' ? 'max-age=31536000; includeSubDomains' : false,
    }),
  )
  app.onError(createErrorHandler(logger))
  app.notFound(createNotFoundHandler())

  app.get('/health', (context) => context.json({ status: 'ok', version: APP_INFO.version }))
  app.route('/config', configRoutes(env))

  app.use('/auth/*', mutationGuard(allowedWebOrigins(env)), sizeLimit(API_LIMITS.jsonBodyBytes))
  app.use('/auth/*', authEmailLimits({ limiter, clientIp: services.clientIp, readEmail: emailOf }))
  app.on(['GET', 'POST'], '/auth/*', async (context) =>
    withRetryAfter(await auth.handler(withClientIp(context, services))),
  )

  app.use('/workflows/*', ...guarded, noStore)
  app.route('/workflows', workflowCommunityRoutes({ service: services.community }))
  app.route(
    '/workflows',
    workflowRoutes({ service: services.workflows, events, limiter, resolveUser }),
  )

  app.use('/live/*', ...guarded, noStore)
  app.route(
    '/live',
    liveRoutes({ hub: services.live, demo: services.liveDemo, limiter, resolveUser }),
  )

  app.use('/community/*', ...guarded, noStore)
  app.route('/community', communityRoutes({ service: services.community, limiter }))

  app.use('/projects/*', ...guarded, noStore)
  app.route('/projects', projectRoutes({ service: services.projects, limiter }))

  app.route(
    '/mcp',
    mcpRoutes({
      env,
      logger,
      limiter,
      mcpTokens: services.mcpTokens,
      mcpUploads: services.mcpUploads,
      mcpDownloads: services.mcpDownloads,
      workflows: services.workflows,
      projects: services.projects,
      live: services.live,
    }),
  )

  app.use('/uploads/*', noStore)
  app.route(
    '/uploads',
    mcpUploadRoutes({
      service: services.mcpUploads,
      limiter,
      clientIp: services.clientIp,
    }),
  )

  app.use('/downloads/*', noStore)
  app.route(
    '/downloads',
    mcpDownloadRoutes({
      service: services.mcpDownloads,
      limiter,
      clientIp: services.clientIp,
    }),
  )

  app.use('/mcp-tokens/*', ...guarded, noStore)
  app.route('/mcp-tokens', mcpTokenRoutes({ service: services.mcpTokens, limiter }))

  return { app, services }
}

function redactSecrets(path: string): string {
  return path.replace(/^\/api\/(uploads|downloads)\/[^/]+/, '/api/$1/:secret')
}

function withClientIp(context: Context, services: Services): Request {
  const headers = new Headers(context.req.raw.headers)
  headers.set(CLIENT_IP_HEADER, services.clientIp(context))
  return new Request(context.req.raw, { headers })
}

const DEFAULT_RETRY_AFTER_SECONDS = '60'

function withRetryAfter(response: Response): Response {
  if (response.status !== 429 || response.headers.has('retry-after')) return response
  const headers = new Headers(response.headers)
  headers.set('retry-after', headers.get('x-retry-after') ?? DEFAULT_RETRY_AFTER_SECONDS)
  return new Response(response.body, { status: response.status, headers })
}
