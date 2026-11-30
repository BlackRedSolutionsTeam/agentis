import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context } from 'hono'
import type { Env } from '../env'

export type ClientIpResolver = (context: Context) => string

export const CLIENT_IP_HEADER = 'x-agentis-client-ip'

export function createClientIpResolver(env: Env): ClientIpResolver {
  const trustedHeader = env.TRUSTED_IP_HEADER?.toLowerCase()
  return (context) => {
    if (trustedHeader !== undefined) {
      const value = context.req.header(trustedHeader)?.split(',').at(-1)?.trim()
      if (value !== undefined && value !== '') return value
    }
    return getConnInfo(context).remote.address ?? 'unknown'
  }
}
