import type { AutosaveSnapshot } from '@/features/workspace'
import { ApiError } from '@/shared/api/http'

export type CloudState = 'saving' | 'saved' | 'error' | 'offline' | 'conflict'

export function cloudStateOf(snapshot: AutosaveSnapshot): CloudState {
  switch (snapshot.status) {
    case 'pending':
    case 'saving':
      return 'saving'
    case 'conflict':
      return 'conflict'
    case 'error':
      return snapshot.error instanceof ApiError && snapshot.error.code === 'network'
        ? 'offline'
        : 'error'
    default:
      return 'saved'
  }
}

export function savedAgo(savedAt: number | null, now: number): string {
  if (savedAt === null) return 'Salvo na nuvem'
  const seconds = Math.max(0, Math.round((now - savedAt) / 1000))
  if (seconds < 60) return 'Salvo na nuvem'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `Salvo há ${minutes} min`
  const hours = Math.floor(minutes / 60)
  return `Salvo há ${hours} h`
}
