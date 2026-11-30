import { useEffect, useSyncExternalStore } from 'react'
import { useEffectsStore, type EffectsPreference } from './effectsStore'

const QUERY = '(prefers-reduced-motion: reduce)'

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(QUERY)
  media.addEventListener('change', onChange)
  return () => {
    media.removeEventListener('change', onChange)
  }
}

function getSnapshot(): boolean {
  return window.matchMedia(QUERY).matches
}

function getServerSnapshot(): boolean {
  return false
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

export function useEffectsLevel(): EffectsPreference {
  const preference = useEffectsStore((state) => state.preference)
  const systemReduced = usePrefersReducedMotion()
  return systemReduced ? 'reduced' : preference
}

export function useMotionAttribute(): void {
  const preference = useEffectsStore((state) => state.preference)
  useEffect(() => {
    document.documentElement.dataset.motion = preference === 'reduced' ? 'reduced' : 'full'
  }, [preference])
}
