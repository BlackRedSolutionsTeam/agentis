import { useEffect, useState } from 'react'

const SKELETON_DELAY_MS = 150

export function useDelayedFlag(active: boolean, delayMs = SKELETON_DELAY_MS): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!active) return undefined
    const timer = setTimeout(() => {
      setReady(true)
    }, delayMs)
    return () => {
      clearTimeout(timer)
      setReady(false)
    }
  }, [active, delayMs])
  return active && ready
}
