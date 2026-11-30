import { motion } from 'motion/react'
import { Bot, FileText, Sparkles } from 'lucide-react'
import { useEffectsLevel, variants } from '@/shared/motion'
import { AGENT_COLOR_HEX, SKILL_COLOR_HEX } from '@/shared/ui/agentVisuals'
import { Button } from '@/shared/ui/Button'
import { EnergyPath } from './EnergyPath'

interface EmptyStateProps {
  onCreateAgent: () => void
  onCreateSkill: () => void
  onLoadExample: () => void
  onImport: () => void
}

const GHOST_PATH = 'M 148 56 C 224 56, 224 88, 300 88'

export function EmptyState({
  onCreateAgent,
  onCreateSkill,
  onLoadExample,
  onImport,
}: EmptyStateProps) {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <motion.div
      variants={reduced ? variants.reducedFade : variants.emptyState}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="empty-state"
    >
      <div className="empty-demo" aria-hidden="true">
        <div className="ghost-node ghost-agent">
          <Bot size={20} style={{ color: AGENT_COLOR_HEX.cyan }} />
          <span />
        </div>
        <div className="ghost-node ghost-skill">
          <FileText size={14} style={{ color: SKILL_COLOR_HEX }} />
          <span />
        </div>
        <svg viewBox="0 0 420 140" className="empty-wire">
          <EnergyPath
            id="empty-demo"
            path={GHOST_PATH}
            sx={148}
            sy={56}
            tx={300}
            ty={88}
            from={AGENT_COLOR_HEX.cyan}
            to={SKILL_COLOR_HEX}
            intensity="related"
            fx={reduced ? 'off' : 'high'}
            particles
            cometBudget={3}
            fresh={false}
            leaving={false}
            cycle={2.5}
          />
        </svg>
      </div>
      <h2 className="font-display text-[28px] leading-tight font-semibold tracking-tight">
        Comece pelo seu primeiro agente
      </h2>
      <p className="text-text-2 text-[13px]">
        Crie agentes, escreva skills e ligue quem acessa o quê.
      </p>
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        <Button variant="primary" onClick={onCreateAgent}>
          <Bot size={15} aria-hidden="true" />
          Criar agente
        </Button>
        <Button variant="secondary" onClick={onCreateSkill}>
          <FileText size={15} aria-hidden="true" />
          Criar skill
        </Button>
        <Button variant="ghost" onClick={onLoadExample}>
          <Sparkles size={15} aria-hidden="true" />
          Carregar exemplo
        </Button>
      </div>
      <button
        type="button"
        onClick={onImport}
        className="text-text-3 hover:text-text-2 text-xs underline-offset-4 transition-colors duration-(--dur-fast) hover:underline"
      >
        ou arraste um arquivo .agent aqui
      </button>
    </motion.div>
  )
}
