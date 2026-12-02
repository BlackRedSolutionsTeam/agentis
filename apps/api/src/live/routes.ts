import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { API_LIMITS, idParam } from '../contract'
import type { UserResolver } from '../auth/requireUser'
import type { AppEnv } from '../http/context'
import { notFound } from '../http/problem'
import { sleep } from '../http/sleep'
import { parseInput } from '../http/validate'
import { limitBy, rateLimited, sizeLimit } from '../security/guards'
import type { RateLimiter } from '../security/rateLimit'
import type { LiveDemo } from './demo'
import type { LiveHub } from './hub'

const MAX_STREAMS_PER_USER = 5
const HEARTBEAT_MS = 25_000
const SESSION_RECHECK_MS = 60_000
const DEMO_RULE = { window: 60, max: 6 }

export interface LiveRouteDeps {
  hub: LiveHub
  demo: LiveDemo
  limiter: RateLimiter
  resolveUser: UserResolver
}

export function liveRoutes(deps: LiveRouteDeps): Hono<AppEnv> {
  const { hub, demo } = deps
  const app = new Hono<AppEnv>()

  app.use('*', sizeLimit(API_LIMITS.jsonBodyBytes))

  app.get('/', (context) => context.json({ runs: hub.list(context.var.user.id) }))

  app.post(
    '/demo',
    limitBy(deps.limiter, 'live-demo', DEMO_RULE, (context) => context.var.user.id),
    (context) => context.json({ run: demo.start(context.var.user.id) }, 201),
  )

  app.post('/clear', (context) => context.json({ runIds: hub.clearFinished(context.var.user.id) }))

  app.post('/:id/dismiss', (context) => {
    const { id } = parseInput(idParam, { id: context.req.param('id') })
    if (hub.get(context.var.user.id, id) === undefined) throw notFound('Execução não encontrada.')
    demo.stopRun(id)
    hub.dismiss(context.var.user.id, id)
    return context.json({ runIds: [id] })
  })

  app.get('/events', (context) => {
    const user = context.var.user
    if (hub.connectionCount(user.id) >= MAX_STREAMS_PER_USER) throw rateLimited(10)
    const headers = context.req.raw.headers
    return streamSSE(context, async (stream) => {
      const ended = new AbortController()
      const end = (): void => {
        ended.abort()
      }
      const subscription = hub.subscribe(
        user.id,
        (event) => {
          stream.writeSSE({ event: event.type, data: JSON.stringify(event.data) }).catch(end)
        },
        end,
      )
      stream.onAbort(end)
      await stream.writeSSE({ event: 'ready', data: JSON.stringify({ runs: hub.list(user.id) }) })
      let sinceRecheck = 0
      while (!ended.signal.aborted) {
        await sleep(HEARTBEAT_MS, ended.signal)
        if (ended.signal.aborted) break
        await stream.write(': heartbeat\n\n')
        sinceRecheck += HEARTBEAT_MS
        if (sinceRecheck >= SESSION_RECHECK_MS) {
          sinceRecheck = 0
          if ((await deps.resolveUser(headers)) === null) end()
        }
      }
      subscription.close()
    })
  })

  return app
}
