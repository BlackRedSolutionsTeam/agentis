import type { WorkflowUpdatedEvent } from '../contract'

export type WorkflowEvent =
  { type: 'updated'; data: WorkflowUpdatedEvent } | { type: 'deleted'; data: Record<string, never> }

export interface Subscription {
  close: () => void
}

export interface WorkflowEvents {
  publish: (workflowId: string, event: WorkflowEvent) => void
  subscribe: (
    workflowId: string,
    userId: string,
    listener: (event: WorkflowEvent) => void,
    onClose: () => void,
  ) => Subscription
  connectionCount: (userId: string) => number
  closeUser: (userId: string) => void
}

interface Entry {
  workflowId: string
  userId: string
  listener: (event: WorkflowEvent) => void
  onClose: () => void
}

export function createWorkflowEvents(): WorkflowEvents {
  const entries = new Set<Entry>()

  function remove(entry: Entry): void {
    if (entries.delete(entry)) entry.onClose()
  }

  return {
    publish: (workflowId, event) => {
      for (const entry of entries) {
        if (entry.workflowId === workflowId) entry.listener(event)
      }
    },
    subscribe: (workflowId, userId, listener, onClose) => {
      const entry: Entry = { workflowId, userId, listener, onClose }
      entries.add(entry)
      return {
        close: () => {
          entries.delete(entry)
        },
      }
    },
    connectionCount: (userId) => [...entries].filter((entry) => entry.userId === userId).length,
    closeUser: (userId) => {
      for (const entry of [...entries]) {
        if (entry.userId === userId) remove(entry)
      }
    },
  }
}
