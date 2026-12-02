import type { AgentColor } from '@agentis/core'
import { apiJson } from './http'
import {
  projectDeletedSchema,
  projectListSchema,
  projectSummarySchema,
  type ProjectDeleted,
  type ProjectList,
  type ProjectSummary,
} from './contract'

export interface ProjectPatch {
  name?: string
  color?: AgentColor
  after?: string | null
}

function path(id: string, suffix = ''): string {
  return `/api/projects/${encodeURIComponent(id)}${suffix}`
}

export const projectsApi = {
  list: (): Promise<ProjectList> => apiJson('/api/projects', projectListSchema),

  create: (input: { name: string; color?: AgentColor }): Promise<ProjectSummary> =>
    apiJson('/api/projects', projectSummarySchema, { method: 'POST', json: input }),

  update: (id: string, patch: ProjectPatch): Promise<ProjectSummary> =>
    apiJson(path(id), projectSummarySchema, { method: 'PATCH', json: patch }),

  remove: (id: string): Promise<ProjectDeleted> =>
    apiJson(path(id), projectDeletedSchema, { method: 'DELETE' }),

  restore: (id: string): Promise<ProjectSummary> =>
    apiJson(path(id, '/restore'), projectSummarySchema, { method: 'POST' }),
}
