import { motion } from 'motion/react'
import { Bot, LayoutGrid, Maximize, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { SPRING, useEffectsLevel } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { Tooltip } from '@/shared/ui/Tooltip'
import { useCanvasCommands } from './useCanvasCommands'

export const DRAG_MIME = 'application/x-agentis-node'

interface DockItemProps {
  label: string
  shortcut: string
  icon: ReactNode
  tone?: 'agent'
  onClick: () => void
  dragKind?: 'agent'
}

function DockItem({ label, shortcut, icon, tone, onClick, dragKind }: DockItemProps) {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <Tooltip label={label} shortcut={shortcut} side="top">
      <motion.div
        whileHover={reduced ? undefined : { y: -2, scale: 1.06 }}
        whileTap={reduced ? undefined : { scale: 0.96 }}
        transition={SPRING.snappy}
        className="inline-flex"
      >
        <button
          type="button"
          aria-label={label}
          draggable={dragKind !== undefined}
          onDragStart={(event) => {
            if (dragKind === undefined) return
            event.dataTransfer.setData(DRAG_MIME, dragKind)
            event.dataTransfer.effectAllowed = 'copy'
          }}
          onClick={onClick}
          className={cn('dock-item', tone === 'agent' && 'text-agent')}
        >
          {icon}
          {dragKind !== undefined && <Plus size={10} className="dock-plus" aria-hidden="true" />}
        </button>
      </motion.div>
    </Tooltip>
  )
}

export function Dock() {
  const commands = useCanvasCommands()
  return (
    <motion.div
      role="toolbar"
      aria-label="Criar e organizar"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING.panel}
      className="canvas-dock"
    >
      <DockItem
        label="Criar agente"
        shortcut="A"
        tone="agent"
        dragKind="agent"
        icon={<Bot size={20} aria-hidden="true" />}
        onClick={() => {
          commands.addNode('agent')
        }}
      />
      <span className="dock-separator" aria-hidden="true" />
      <DockItem
        label="Organizar"
        shortcut="L"
        icon={<LayoutGrid size={20} aria-hidden="true" />}
        onClick={commands.organize}
      />
      <DockItem
        label="Ajustar à tela"
        shortcut="F"
        icon={<Maximize size={20} aria-hidden="true" />}
        onClick={commands.fit}
      />
    </motion.div>
  )
}
