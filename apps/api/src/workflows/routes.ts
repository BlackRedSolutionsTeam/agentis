import { Hono, type Context, type MiddlewareHandler } from 'hono'
import { streamSSE } from 'hono/streaming'
import {
  API_LIMITS,
  createWorkflowBody,
  duplicateWorkflowBody,
  idParam,
  importWorkflowQuery,
  listWorkflowsQuery,
  moveWorkflowsBody,
  patchWorkflowBody,
  saveWorkflowBody,
} from '../contract'
import type { UserResolver } from '../auth/requireUser'
import type { AppEnv } from '../http/context'
import { parseInput, parseJsonText, readJsonBody } from '../http/validate'
import { limitBy, rateLimited, sizeLimitFor } from '../security/guards'
import type { RateLimiter } from '../security/rateLimit'
import type { WorkflowEvents } from './events'
import type { EditMeta, WorkflowService } from './service'

const SAVE_RULE = { window: 60, max: 120 }
const BIG_WRITE_RULE = { window: 3600, max: API_LIMITS.bigWritesPerHour }
const MAX_STREAMS_PER_USER = 5
const HEARTBEAT_MS = 25_000
const SESSION_RECHECK_MS = 60_000
const CLIENT_ID_MAX = 100

export interface WorkflowRouteDeps {
  service: WorkflowService
  events: WorkflowEvents
  limiter: RateLimiter
  resolveUser: UserResolver
}

function workflowId(context: Context<AppEnv>): string {
  return parseInput(idParam, { id: context.req.param('id') }).id
}

function editMeta(context: Context<AppEnv>): EditMeta {
  const clientId = context.req.header('x-agentis-client')?.trim().slice(0, CLIENT_ID_MAX)
  return { source: 'web', ...(clientId === undefined || clientId === '' ? {} : { clientId }) }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true },
    )
  })
}

function isBigBody(context: Context<AppEnv>): boolean {
  const length = Number(context.req.header('content-length') ?? Number.POSITIVE_INFINITY)
  return !(length <= API_LIMITS.bigBodyBytes)
}

function limitBigWrites(limiter: RateLimiter): MiddlewareHandler<AppEnv> {
  const guard = limitBy(
    limiter,
    'workflow-big-write',
    BIG_WRITE_RULE,
    (context) => context.var.user.id,
  )
  return (context, next) => (isBigBody(context) ? guard(context, next) : next())
}

export function workflowRoutes(deps: WorkflowRouteDeps): Hono<AppEnv> {
  const { service, events } = deps
  const app = new Hono<AppEnv>()

  app.use(
    '*',
    sizeLimitFor((context) =>
      context.req.method === 'PUT' || context.req.path.endsWith('/import')
        ? API_LIMITS.documentBodyBytes
        : API_LIMITS.jsonBodyBytes,
    ),
  )

  app.get('/', async (context) => {
    const query = parseInput(listWorkflowsQuery, context.req.query())
    return context.json(await service.list(context.var.user.id, query))
  })

  app.post('/', async (context) => {
    const body = parseInput(createWorkflowBody, await readJsonBody(context.req.raw))
    return context.json(await service.create(context.var.user.id, body), 201)
  })

  app.post(
    '/import',
    limitBy(deps.limiter, 'workflow-big-write', BIG_WRITE_RULE, (context) => context.var.user.id),
    async (context) => {
      const query = parseInput(importWorkflowQuery, context.req.query())
      const text = await context.req.text()
      return context.json(
        await service.importFile(context.var.user.id, text, { projectId: query.project }),
        201,
      )
    },
  )

  app.post('/move', async (context) => {
    const body = parseInput(moveWorkflowsBody, await readJsonBody(context.req.raw))
    return context.json(await service.move(context.var.user.id, body.workflowIds, body.projectId))
  })

  app.get('/:id', async (context) =>
    context.json(await service.get(context.var.user.id, workflowId(context))),
  )

  app.get('/:id/head', async (context) =>
    context.json(await service.head(context.var.user.id, workflowId(context))),
  )

  app.put(
    '/:id',
    limitBy(deps.limiter, 'workflow-save', SAVE_RULE, (context) => context.var.user.id),
    limitBigWrites(deps.limiter),
    async (context) => {
      const id = workflowId(context)
      const body = parseInput(saveWorkflowBody, await readJsonBody(context.req.raw))
      return context.json(await service.save(context.var.user.id, id, body, editMeta(context)))
    },
  )

  app.patch('/:id', async (context) => {
    const id = workflowId(context)
    const body = parseInput(patchWorkflowBody, await readJsonBody(context.req.raw))
    return context.json(await service.patch(context.var.user.id, id, body, editMeta(context)))
  })

  app.post('/:id/duplicate', async (context) => {
    const id = workflowId(context)
    const raw = await context.req.text()
    const body = parseInput(duplicateWorkflowBody, raw.trim() === '' ? {} : parseJsonText(raw))
    return context.json(await service.duplicate(context.var.user.id, id, body.name), 201)
  })

  app.delete('/:id', async (context) => {
    await service.remove(context.var.user.id, workflowId(context))
    return context.body(null, 204)
  })

  app.post('/:id/restore', async (context) =>
    context.json(await service.restore(context.var.user.id, workflowId(context))),
  )

  app.get('/:id/events', async (context) => {
    const user = context.var.user
    const id = workflowId(context)
    const head = await service.head(user.id, id)
    if (events.connectionCount(user.id) >= MAX_STREAMS_PER_USER) throw rateLimited(10)
    const headers = context.req.raw.headers
    return streamSSE(context, async (stream) => {
      const ended = new AbortController()
      const end = (): void => {
        ended.abort()
      }
      const subscription = events.subscribe(
        id,
        user.id,
        (event) => {
          stream.writeSSE({ event: event.type, data: JSON.stringify(event.data) }).catch(end)
        },
        end,
      )
      stream.onAbort(end)
      await stream.writeSSE({ event: 'ready', data: JSON.stringify(head) })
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
