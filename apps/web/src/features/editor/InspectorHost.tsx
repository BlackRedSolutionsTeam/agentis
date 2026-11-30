import { AnimatePresence, motion } from 'motion/react'
import { useEffect } from 'react'
import { AgentInspector } from '@/features/agents'
import { deleteItems, toggleLink, useCanvasCommands } from '@/features/canvas'
import { SkillInspector } from '@/features/skills'
import { useWorkspaceStore } from '@/features/workspace'
import { DURATION, EASE, useEffectsLevel, variants } from '@/shared/motion'
import { useAppStore } from './appStore'

interface InspectorHostProps {
  onFocusNode: (id: string) => void
}

export function InspectorHost({ onFocusNode }: InspectorHostProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const commands = useCanvasCommands()
  const nodeId = useWorkspaceStore((state) =>
    state.selection.nodeIds.length === 1 && state.selection.linkIds.length === 0
      ? (state.selection.nodeIds[0] ?? null)
      : null,
  )
  const kind = useWorkspaceStore((state) => {
    if (nodeId === null) return null
    if (state.workspace?.agents.some((agent) => agent.id === nodeId) === true) return 'agent'
    return state.workspace?.skills.some((skill) => skill.id === nodeId) === true ? 'skill' : null
  })
  const dismissed = useAppStore((state) => state.dismissedInspectorFor)
  const dismissInspector = useAppStore((state) => state.dismissInspector)
  const open = nodeId !== null && kind !== null && dismissed !== nodeId

  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => {
      commands.revealNode(nodeId, { inspectorOpen: true })
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [open, nodeId, commands])

  function close(): void {
    if (nodeId !== null) dismissInspector(nodeId)
  }

  function remove(): void {
    if (nodeId !== null) void deleteItems([nodeId], [], close)
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          key="inspector"
          aria-label={kind === 'agent' ? 'Editar agente' : 'Editar skill'}
          variants={reduced ? variants.reducedFade : variants.slideFromRight}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="bg-surface-1 shadow-float absolute top-14 right-3 bottom-3 z-20 w-[360px] overflow-hidden rounded-xl min-[1100px]:w-[400px]"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={nodeId}
              initial={{ opacity: 0, y: reduced ? 0 : 4 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: { duration: DURATION.base, ease: EASE.standard },
              }}
              exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
              className="h-full"
            >
              {kind === 'agent' ? (
                <AgentInspector
                  agentId={nodeId}
                  onClose={close}
                  onDelete={remove}
                  onToggleLink={toggleLink}
                  onFocusNode={onFocusNode}
                />
              ) : (
                <SkillInspector
                  skillId={nodeId}
                  onClose={close}
                  onDelete={remove}
                  onToggleLink={toggleLink}
                  onFocusNode={onFocusNode}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
