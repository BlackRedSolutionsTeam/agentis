import { useEffect, useRef } from 'react'
import { useBlocker } from 'react-router'
import { getFileGateway, saveAgentFile, useWorkspaceStore } from '@/features/workspace'
import { confirm } from '@/shared/ui/confirmStore'
import { toast } from '@/shared/ui/toastStore'
import { isClean, resolveLeave } from './leaveGuard'
import type { EditorSession } from './useEditorSession'

type GuardedSession = Pick<EditorSession, 'saveStatus' | 'flush'>

async function downloadCurrent(): Promise<boolean> {
  const workspace = useWorkspaceStore.getState().workspace
  if (workspace === null) return false
  try {
    return (await saveAgentFile(getFileGateway(), workspace)).status === 'saved'
  } catch {
    toast('Não foi possível baixar o arquivo.', { kind: 'error' })
    return false
  }
}

function askToDiscard(): ReturnType<typeof confirm> {
  return confirm({
    title: 'Sair sem salvar?',
    message:
      'As últimas alterações deste workflow não chegaram ao servidor. Se você sair agora, elas serão descartadas.',
    details: 'Você pode baixar o .agent com tudo o que está na tela antes de sair.',
    confirmLabel: 'Sair e descartar',
    extraLabel: 'Baixar .agent e sair',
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
      download: downloadCurrent,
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
