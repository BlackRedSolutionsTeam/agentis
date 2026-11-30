import { LIMITS } from '@agentis/core'

export interface History<T> {
  past: T[]
  present: T
  future: T[]
  lastGroup: { key: string; at: number } | null
}

export interface PushOptions {
  group?: string
  at: number
  limit?: number
  groupWindowMs?: number
}

export function createHistory<T>(present: T): History<T> {
  return { past: [], present, future: [], lastGroup: null }
}

export function pushHistory<T>(history: History<T>, next: T, options: PushOptions): History<T> {
  const limit = options.limit ?? LIMITS.undoSteps
  const windowMs = options.groupWindowMs ?? LIMITS.undoGroupMs
  const { group, at } = options
  const grouped =
    group !== undefined &&
    history.lastGroup !== null &&
    history.lastGroup.key === group &&
    at - history.lastGroup.at <= windowMs
  const lastGroup = group === undefined ? null : { key: group, at }
  if (grouped) return { ...history, present: next, future: [], lastGroup }
  return {
    past: [...history.past, history.present].slice(-limit),
    present: next,
    future: [],
    lastGroup,
  }
}

export function replacePresent<T>(history: History<T>, next: T): History<T> {
  return { ...history, present: next }
}

export function canUndo<T>(history: History<T>): boolean {
  return history.past.length > 0
}

export function canRedo<T>(history: History<T>): boolean {
  return history.future.length > 0
}

export function undoHistory<T>(history: History<T>): History<T> {
  const previous = history.past[history.past.length - 1]
  if (previous === undefined) return history
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    lastGroup: null,
  }
}

export function redoHistory<T>(history: History<T>): History<T> {
  const [next, ...rest] = history.future
  if (next === undefined) return history
  return {
    past: [...history.past, history.present],
    present: next,
    future: rest,
    lastGroup: null,
  }
}
