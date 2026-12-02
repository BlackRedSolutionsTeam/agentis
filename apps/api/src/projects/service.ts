import {
  LIMITS,
  nextColor,
  positionAfter,
  projectNameKey,
  respacePositions,
  validateProjectName,
  type AgentColor,
  type DomainError,
} from '@agentis/core'
import type { Database } from '../db/client'
import { API_LIMITS, type ProjectDeleted, type ProjectList, type ProjectSummary } from '../contract'
import { ProblemError, notFound } from '../http/problem'
import {
  activeIdsInProject,
  countUnassigned,
  lockOwner,
  type Executor,
  type Transaction,
} from '../workflows/repository'
import {
  clearProjectDeleted,
  countActiveProjects,
  findActiveProject,
  findRestorableProject,
  insertProject,
  isNameTaken,
  listActiveProjects,
  markProjectDeleted,
  purgeDeletedProjects,
  setProjectPositions,
  updateProject,
  type ProjectChanges,
  type ProjectWithCount,
} from './repository'

export const PROJECT_NOT_FOUND = 'Projeto não encontrado.'

export function toProjectSummary(row: ProjectWithCount): ProjectSummary {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    position: row.position,
    workflowCount: row.workflowCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function requireOwnProject(
  db: Executor,
  ownerId: string,
  id: string,
): Promise<ProjectWithCount> {
  const row = await findActiveProject(db, ownerId, id)
  if (row === undefined) throw notFound(PROJECT_NOT_FOUND)
  return row
}

function validationProblem(error: DomainError): ProblemError {
  return new ProblemError('validation_failed', error.message, {
    errors: [{ field: error.field ?? '', code: error.code, message: error.message }],
  })
}

function nameOrThrow(raw: string): string {
  const result = validateProjectName(raw)
  if (!result.ok) throw validationProblem(result.error)
  return result.value
}

function nameTakenProblem(name: string): ProblemError {
  return new ProblemError('project_name_taken', `Já existe um projeto chamado "${name}".`)
}

async function assertNameFree(
  tx: Transaction,
  ownerId: string,
  name: string,
  exceptId?: string,
): Promise<void> {
  if (await isNameTaken(tx, ownerId, projectNameKey(name), exceptId)) {
    throw nameTakenProblem(name)
  }
}

async function assertBelowLimit(tx: Transaction, ownerId: string): Promise<void> {
  if ((await countActiveProjects(tx, ownerId)) >= LIMITS.projects) {
    throw new ProblemError(
      'project_limit',
      `A conta chegou ao limite de segurança de ${LIMITS.projects} projetos. Exclua algum para criar outro.`,
    )
  }
}

async function reorder(
  tx: Transaction,
  ownerId: string,
  id: string,
  afterId: string | null,
): Promise<number> {
  const others = (await listActiveProjects(tx, ownerId)).filter((row) => row.id !== id)
  const placed = positionAfter(others, afterId)
  if (placed.ok) return placed.value
  if (placed.error.code === 'not-found') throw notFound('Projeto anterior não encontrado.')
  const ids = others.map((row) => row.id)
  ids.splice(afterId === null ? 0 : ids.indexOf(afterId) + 1, 0, id)
  const slots = respacePositions(ids)
  await setProjectPositions(
    tx,
    ownerId,
    slots.filter((slot) => slot.id !== id),
  )
  return slots.find((slot) => slot.id === id)?.position ?? ids.length
}

export function createProjectService(deps: { db: Database }) {
  const { db } = deps

  return {
    async list(userId: string): Promise<ProjectList> {
      const rows = await listActiveProjects(db, userId)
      return {
        items: rows.map(toProjectSummary),
        unassignedCount: await countUnassigned(db, userId),
      }
    },

    async get(userId: string, id: string): Promise<ProjectSummary> {
      return toProjectSummary(await requireOwnProject(db, userId, id))
    },

    async create(
      userId: string,
      input: { name: string; color?: AgentColor | undefined },
    ): Promise<ProjectSummary> {
      const name = nameOrThrow(input.name)
      return db.transaction(async (tx) => {
        await lockOwner(tx, userId)
        await assertBelowLimit(tx, userId)
        await assertNameFree(tx, userId, name)
        const existing = await listActiveProjects(tx, userId)
        const last = existing.at(-1)
        const position = positionAfter(existing, last?.id ?? null)
        const row = await insertProject(tx, {
          ownerId: userId,
          name,
          nameKey: projectNameKey(name),
          color: input.color ?? nextColor(existing.map((item) => item.color)),
          position: position.ok ? position.value : existing.length + 1,
        })
        return toProjectSummary(row)
      })
    },

    async update(
      userId: string,
      id: string,
      input: {
        name?: string | undefined
        color?: AgentColor | undefined
        after?: string | null | undefined
      },
    ): Promise<ProjectSummary> {
      const name = input.name === undefined ? undefined : nameOrThrow(input.name)
      return db.transaction(async (tx) => {
        await lockOwner(tx, userId)
        await requireOwnProject(tx, userId, id)
        if (input.after === id) throw notFound('Projeto anterior não encontrado.')
        if (name !== undefined) await assertNameFree(tx, userId, name, id)
        const changes: ProjectChanges = {
          ...(name === undefined ? {} : { name, nameKey: projectNameKey(name) }),
          ...(input.color === undefined ? {} : { color: input.color }),
        }
        if (input.after !== undefined) {
          changes.position = await reorder(tx, userId, id, input.after)
        }
        return toProjectSummary(await updateProject(tx, userId, id, changes))
      })
    },

    async remove(userId: string, id: string): Promise<ProjectDeleted> {
      return db.transaction(async (tx) => {
        await lockOwner(tx, userId)
        const movedWorkflowIds = await activeIdsInProject(tx, userId, id)
        const deletedAt = await markProjectDeleted(tx, userId, id)
        if (deletedAt === undefined) throw notFound(PROJECT_NOT_FOUND)
        await purgeDeletedProjects(tx, API_LIMITS.restoreWindowMinutes, userId)
        const restorableUntil = new Date(
          deletedAt.getTime() + API_LIMITS.restoreWindowMinutes * 60_000,
        ).toISOString()
        return { movedWorkflowIds, restorableUntil }
      })
    },

    async restore(userId: string, id: string): Promise<ProjectSummary> {
      return db.transaction(async (tx) => {
        await lockOwner(tx, userId)
        const row = await findRestorableProject(tx, userId, id, API_LIMITS.restoreWindowMinutes)
        if (row === undefined) throw notFound('Este projeto não pode mais ser restaurado.')
        await assertBelowLimit(tx, userId)
        await assertNameFree(tx, userId, row.name)
        return toProjectSummary(await clearProjectDeleted(tx, userId, id))
      })
    },

    purgeExpired(): Promise<void> {
      return purgeDeletedProjects(db, API_LIMITS.restoreWindowMinutes)
    },
  }
}

export type ProjectService = ReturnType<typeof createProjectService>
