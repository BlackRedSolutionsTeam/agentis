import { useCallback, useState } from 'react'
import { getFileGateway } from '@/features/workspace'
import type { SaveFileInput, SaveResult } from '@/shared/platform/files/FileGateway'

const SPINNER_DELAY_MS = 150

export type SaveState =
  | { phase: 'idle' }
  | { phase: 'saving'; spinner: boolean }
  | { phase: 'done'; location: string }
  | { phase: 'error'; message: string }

const IDLE: SaveState = { phase: 'idle' }

function messageOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message
  return typeof cause === 'string' ? cause : 'Falha desconhecida ao gravar o arquivo.'
}

export interface ExportSave {
  state: SaveState
  save: (prepare: () => SaveFileInput) => Promise<SaveResult | null>
  reset: () => void
}

export function useExportSave(): ExportSave {
  const [state, setState] = useState<SaveState>(IDLE)

  const save = useCallback(async (prepare: () => SaveFileInput): Promise<SaveResult | null> => {
    setState({ phase: 'saving', spinner: false })
    const timer = setTimeout(() => {
      setState((current) =>
        current.phase === 'saving' ? { phase: 'saving', spinner: true } : current,
      )
    }, SPINNER_DELAY_MS)
    try {
      const input = prepare()
      const result = await getFileGateway().saveFile(input)
      setState(result.status === 'saved' ? { phase: 'done', location: result.location } : IDLE)
      return result.status === 'saved' ? result : null
    } catch (cause) {
      setState({ phase: 'error', message: messageOf(cause) })
      return null
    } finally {
      clearTimeout(timer)
    }
  }, [])

  const reset = useCallback(() => {
    setState(IDLE)
  }, [])

  return { state, save, reset }
}
