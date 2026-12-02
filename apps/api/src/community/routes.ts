import { Hono, type Context } from 'hono'
import {
  API_LIMITS,
  idParam,
  importListingBody,
  listCommunityQuery,
  listingIdParam,
  shareCommunityBody,
} from '../contract'
import type { AppEnv } from '../http/context'
import { parseInput, parseJsonText, readJsonBody } from '../http/validate'
import { limitBy, sizeLimit } from '../security/guards'
import type { RateLimiter } from '../security/rateLimit'
import type { CommunityService } from './service'

const IMPORT_RULE = { window: 3600, max: API_LIMITS.communityImportsPerHour }

function listingId(context: Context<AppEnv>): string {
  return parseInput(listingIdParam, { listingId: context.req.param('listingId') }).listingId
}

function workflowId(context: Context<AppEnv>): string {
  return parseInput(idParam, { id: context.req.param('id') }).id
}

export function communityRoutes(deps: {
  service: CommunityService
  limiter: RateLimiter
}): Hono<AppEnv> {
  const { service } = deps
  const app = new Hono<AppEnv>()
  const limitImports = limitBy(
    deps.limiter,
    'community-import',
    IMPORT_RULE,
    (context) => context.var.user.id,
  )

  app.use('*', sizeLimit(API_LIMITS.jsonBodyBytes))

  app.get('/', async (context) => {
    const query = parseInput(listCommunityQuery, context.req.query())
    return context.json(await service.list(context.var.user.id, query))
  })

  app.get('/:listingId', async (context) =>
    context.json(await service.get(context.var.user.id, listingId(context))),
  )

  app.put('/:listingId/star', async (context) =>
    context.json(await service.star(context.var.user.id, listingId(context))),
  )

  app.delete('/:listingId/star', async (context) =>
    context.json(await service.unstar(context.var.user.id, listingId(context))),
  )

  app.post('/:listingId/import', limitImports, async (context) => {
    const id = listingId(context)
    const raw = await context.req.text()
    const body = parseInput(importListingBody, raw.trim() === '' ? {} : parseJsonText(raw))
    return context.json(await service.importListing(context.var.user.id, id, body), 201)
  })

  return app
}

export function workflowCommunityRoutes(deps: { service: CommunityService }): Hono<AppEnv> {
  const { service } = deps
  const app = new Hono<AppEnv>()
  const limitBody = sizeLimit(API_LIMITS.jsonBodyBytes)

  app.get('/:id/community', async (context) =>
    context.json(await service.status(context.var.user.id, workflowId(context))),
  )

  app.put('/:id/community', limitBody, async (context) => {
    const id = workflowId(context)
    const body = parseInput(shareCommunityBody, await readJsonBody(context.req.raw))
    return context.json(await service.setShared(context.var.user.id, id, body.shared))
  })

  app.post('/:id/detach', limitBody, async (context) =>
    context.json(await service.detach(context.var.user.id, workflowId(context))),
  )

  return app
}
