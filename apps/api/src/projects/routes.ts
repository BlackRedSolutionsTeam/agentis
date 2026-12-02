import { Hono, type Context } from 'hono'
import { API_LIMITS, createProjectBody, idParam, patchProjectBody } from '../contract'
import type { AppEnv } from '../http/context'
import { parseInput, readJsonBody } from '../http/validate'
import { limitBy, sizeLimit } from '../security/guards'
import type { RateLimiter } from '../security/rateLimit'
import type { ProjectService } from './service'

const PROJECT_WRITE_RULE = { window: 3600, max: API_LIMITS.projectWritesPerHour }

function projectId(context: Context<AppEnv>): string {
  return parseInput(idParam, { id: context.req.param('id') }).id
}

export function projectRoutes(deps: {
  service: ProjectService
  limiter: RateLimiter
}): Hono<AppEnv> {
  const { service } = deps
  const app = new Hono<AppEnv>()
  const limitWrites = limitBy(
    deps.limiter,
    'project-write',
    PROJECT_WRITE_RULE,
    (context) => context.var.user.id,
  )

  app.use('*', sizeLimit(API_LIMITS.jsonBodyBytes))

  app.get('/', async (context) => context.json(await service.list(context.var.user.id)))

  app.post('/', limitWrites, async (context) => {
    const body = parseInput(createProjectBody, await readJsonBody(context.req.raw))
    return context.json(await service.create(context.var.user.id, body), 201)
  })

  app.patch('/:id', async (context) => {
    const id = projectId(context)
    const body = parseInput(patchProjectBody, await readJsonBody(context.req.raw))
    return context.json(await service.update(context.var.user.id, id, body))
  })

  app.delete('/:id', async (context) =>
    context.json(await service.remove(context.var.user.id, projectId(context))),
  )

  app.post('/:id/restore', limitWrites, async (context) =>
    context.json(await service.restore(context.var.user.id, projectId(context))),
  )

  return app
}
