import { AnimatePresence, motion } from 'motion/react'
import { Bot, CornerDownRight, Network } from 'lucide-react'
import type { CSSProperties } from 'react'
import { AGENT_ROLE_LABEL, type AgentRole } from '@agentis/core'
import { DURATION, EASE, useEffectsLevel } from '@/shared/motion'
import './roleBadge.css'

interface RoleBadgeProps {
  role: AgentRole
  accent: string
  size?: 'sm' | 'md'
  animated?: boolean
  phase?: number
}

const ICON = { orchestrator: Network, subagent: CornerDownRight, agent: Bot } as const

export function RoleBadge({
  role,
  accent,
  size = 'sm',
  animated = false,
  phase = 0,
}: RoleBadgeProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const Icon = ICON[role]
  const iconSize = size === 'md' ? 13 : 11
  const style = { '--accent': accent, '--phase': `${phase}s` } as CSSProperties
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={role}
        initial={{ opacity: 0, y: reduced ? 0 : 4 }}
        animate={{
          opacity: 1,
          y: 0,
          transition: { duration: reduced ? 0.08 : DURATION.base, ease: EASE.standard },
        }}
        exit={{
          opacity: 0,
          transition: { duration: reduced ? 0.08 : DURATION.fast, ease: EASE.exit },
        }}
        className="role-badge"
        style={style}
        data-role={role}
        data-size={size}
        data-animated={animated && role === 'orchestrator' && !reduced ? '' : undefined}
      >
        <Icon size={iconSize} strokeWidth={2} aria-hidden="true" />
        {AGENT_ROLE_LABEL[role]}
        {role === 'orchestrator' && (
          <span className="role-dots" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <i key={index} style={{ '--i': index } as CSSProperties} />
            ))}
          </span>
        )}
      </motion.span>
    </AnimatePresence>
  )
}
