import type { NodeProps } from '@xyflow/react'
import { motion } from 'motion/react'
import { FileText, Unplug } from 'lucide-react'
import { memo } from 'react'
import { useWorkspaceStore } from '@/features/workspace'
import { SPRING } from '@/shared/motion'
import { SKILL_COLOR_HEX } from '@/shared/ui/agentVisuals'
import { useCanvasUi } from './canvasUiStore'
import type { SkillFlowNode } from './graph'
import { SKILL_HANDLES } from './handles'
import { NodeShell } from './NodeShell'

export const SkillNode = memo(function SkillNode({
  id,
  selected,
  dragging,
}: NodeProps<SkillFlowNode>) {
  const skill = useWorkspaceStore((state) => state.workspace?.skills.find((item) => item.id === id))
  const users = useWorkspaceStore(
    (state) => state.workspace?.links.filter((link) => link.skillId === id).length ?? 0,
  )
  const pings = useCanvasUi((state) => state.pings[id] ?? 0)
  if (skill === undefined) return null
  const fileCount = skill.files.length

  return (
    <NodeShell
      id={id}
      kind="skill"
      accent={SKILL_COLOR_HEX}
      selected={selected}
      dragging={dragging}
      handles={SKILL_HANDLES}
      lonely={users === 0}
    >
      <div className="skill-body">
        <span className="skill-icon" aria-hidden="true">
          <FileText size={16} strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="node-title skill-title" title={skill.name}>
            {skill.name}
          </p>
          <p className="node-chip">
            {fileCount} {fileCount === 1 ? 'arquivo' : 'arquivos'}
          </p>
        </div>
        {users === 0 ? (
          <span className="skill-badge is-orphan">
            <Unplug size={11} aria-hidden="true" />
            solta
          </span>
        ) : (
          <motion.span
            key={pings}
            initial={pings > 0 ? { scale: 1.25 } : false}
            animate={{ scale: 1 }}
            transition={SPRING.snappy}
            className="skill-badge tabular"
            aria-hidden="true"
          >
            ×{users}
          </motion.span>
        )}
      </div>
    </NodeShell>
  )
})
