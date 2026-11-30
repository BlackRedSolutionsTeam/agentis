import { useCallback, useEffect, useState } from 'react'
import { remainingSeconds } from './cooldown'

export interface Cooldown {
  seconds: number
  start: (seconds: number) => void
}

export function useCooldown(): Cooldown {
  const [until, setUntil] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (until === null) return undefined
    const timer = setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= until) setUntil(null)
    }, 250)
    return () => {
      clearInterval(timer)
    }
  }, [until])

  const start = useCallback((seconds: number) => {
    const current = Date.now()
    setNow(current)
    setUntil(current + seconds * 1000)
  }, [])

  return { seconds: remainingSeconds(until, now), start }
}
