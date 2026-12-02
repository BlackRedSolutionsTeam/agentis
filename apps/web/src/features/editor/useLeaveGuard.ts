import { useEffect, useRef } from 'react'
import { useBlocker } from 'react-router'
import { confirm } from '@/shared/ui/confirmStore'
import { isClean, resolveLeave } from './leaveGuard'
import type { EditorSession } from './useEditorSession'

type GuardedSession = Pick<EditorSession, 'saveStatus' | 'flush'>

function askToDiscard(): ReturnType<typeof confirm> {
  return confirm({
    title: 'Sair sem salvar?',
    message:
      'As últimas alterações deste workflow não chegaram ao servidor. Se você sair agora, elas serão descartadas.',
    details: 'Volte ao editor para tentar salvar de novo.',
    confirmLabel: 'Sair e descartar',
    cancelLabel: 'Continuar editando',
  })
}

export function useLeaveGuard(enabled: boolean, session: GuardedSession): void {
  const sessionRef = useRef(session)
  useEffect(() => {
    sessionRef.current = session
  })

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      enabled &&
      currentLocation.pathname !== nextLocation.pathname &&
      !isClean(sessionRef.current.saveStatus()),
  )
  const blockerRef = useRef(blocker)
  useEffect(() => {
    blockerRef.current = blocker
  })

  const blocked = blocker.state === 'blocked'
  useEffect(() => {
    if (!blocked) return undefined
    let active = true
    void resolveLeave({
      status: () => sessionRef.current.saveStatus(),
      flush: () => sessionRef.current.flush(),
      ask: askToDiscard,
    }).then((decision) => {
      if (!active) return
      const current = blockerRef.current
      if (current.state !== 'blocked') return
      if (decision === 'leave') current.proceed()
      else current.reset()
    })
    return () => {
      active = false
    }
  }, [blocked])
}
