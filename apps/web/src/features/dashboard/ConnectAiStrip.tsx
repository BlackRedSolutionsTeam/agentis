import { motion } from 'motion/react'
import { Plug, X } from 'lucide-react'
import { Link } from 'react-router'
import { useEffectsLevel, variants } from '@/shared/motion'

interface ConnectAiStripProps {
  onDismiss: () => void
}

export function ConnectAiStrip({ onDismiss }: ConnectAiStripProps) {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <motion.div
      variants={reduced ? variants.reducedFade : variants.bannerDrop}
      initial="hidden"
      animate="visible"
      exit="exit"
      className="bg-surface-2 border-border flex items-center gap-3 rounded-lg border px-4 py-2.5 text-[13px]"
    >
      <Plug size={16} className="text-agent shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1">Configure seus agentes por IA (Claude Code, Cursor, Codex).</p>
      <Link
        to="/app/conta/ia"
        className="bg-surface-3 hover:bg-surface-1 border-border-strong inline-flex h-9 items-center rounded-md border px-3 font-[550] transition-colors duration-(--dur-fast) pointer-coarse:h-11"
      >
        Conectar
      </Link>
      <button
        type="button"
        aria-label="Dispensar"
        onClick={onDismiss}
        className="text-text-3 hover:text-text grid size-9 place-items-center rounded-md pointer-coarse:size-11"
      >
        <X size={14} aria-hidden="true" />
      </button>
    </motion.div>
  )
}
