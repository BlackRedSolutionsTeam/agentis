import { Panel } from '@xyflow/react'
import { Lock, LockOpen, Maximize, Minus, Plus } from 'lucide-react'
import { IconButton } from '@/shared/ui/Button'
import { useCanvasUi } from './canvasUiStore'
import { useCanvasCommands } from './useCanvasCommands'

export function CanvasControls() {
  const commands = useCanvasCommands()
  const locked = useCanvasUi((state) => state.locked)
  const toggleLocked = useCanvasUi((state) => state.toggleLocked)
  return (
    <Panel position="bottom-left" className="canvas-controls" aria-label="Controles do canvas">
      <IconButton
        label="Aproximar"
        shortcut="⌘+"
        tooltipSide="top"
        icon={<Plus size={16} aria-hidden="true" />}
        onClick={commands.zoomIn}
      />
      <IconButton
        label="Afastar"
        shortcut="⌘-"
        tooltipSide="top"
        icon={<Minus size={16} aria-hidden="true" />}
        onClick={commands.zoomOut}
      />
      <IconButton
        label="Ajustar à tela"
        shortcut="F"
        tooltipSide="top"
        icon={<Maximize size={16} aria-hidden="true" />}
        onClick={commands.fit}
      />
      <IconButton
        label={locked ? 'Destravar o canvas' : 'Travar o canvas'}
        tooltipSide="top"
        aria-pressed={locked}
        icon={
          locked ? <Lock size={16} aria-hidden="true" /> : <LockOpen size={16} aria-hidden="true" />
        }
        onClick={toggleLocked}
      />
    </Panel>
  )
}
