import { motion } from 'motion/react'
import { FileUp, Plus, Sparkles } from 'lucide-react'
import { DURATION, EASE, useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { Skeleton } from '@/shared/ui/Skeleton'
import { Spinner } from '@/shared/ui/Spinner'
import { GraphThumb } from '@/shared/ui/GraphThumb'

export function CardSkeletons({ visible }: { visible: boolean }) {
  return (
    <div
      aria-hidden={!visible}
      className="grid grid-cols-1 gap-4 min-[520px]:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]"
      style={{ opacity: visible ? 1 : 0, transition: `opacity ${DURATION.base}s` }}
    >
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="bg-surface-2 border-border overflow-hidden rounded-xl border">
          <Skeleton className="aspect-[16/10] w-full rounded-none" />
          <div className="flex flex-col gap-2 p-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  )
}

interface EmptyProps {
  onCreate: () => void
  onExample: () => void
  onImport: () => void
  busy: boolean
}

export function EmptyDashboard({ onCreate, onExample, onImport, busy }: EmptyProps) {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <motion.div
      variants={reduced ? variants.reducedFade : variants.emptyState}
      initial="hidden"
      animate="visible"
      className="flex flex-col items-center gap-5 px-4 py-14 text-center"
    >
      <div className="relative w-64">
        <GraphThumb
          className="w-full"
          thumbnail={{
            nodes: [
              { x: 60, y: 420, kind: 'agent' },
              { x: 620, y: 220, kind: 'skill' },
            ],
            edges: [{ from: 0, to: 1, kind: 'skill' }],
          }}
        />
      </div>
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-xl font-semibold">Seu primeiro workflow</h2>
        <p className="text-text-2 text-[13px]">
          Ligue agentes às skills que eles usam e exporte para sua IA.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          variant="primary"
          disabled={busy}
          onClick={onCreate}
          className="h-10 pointer-coarse:h-11"
        >
          <Plus size={15} aria-hidden="true" />
          Criar primeiro workflow
        </Button>
        <Button
          variant="accent"
          disabled={busy}
          onClick={onExample}
          className="h-10 pointer-coarse:h-11"
        >
          {busy ? <Spinner size={14} /> : <Sparkles size={14} aria-hidden="true" />}
          Carregar exemplo
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={onImport}
          className="h-10 pointer-coarse:h-11"
        >
          <FileUp size={14} aria-hidden="true" />
          Importar .agent
        </Button>
      </div>
    </motion.div>
  )
}

export function NoResults({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: DURATION.base, ease: EASE.standard } }}
      className="text-text-2 flex flex-col items-center gap-2 py-16 text-[13px]"
      role="status"
    >
      <p>Nada encontrado para «{query}».</p>
      <Button variant="ghost" onClick={onClear}>
        Limpar busca
      </Button>
    </motion.div>
  )
}
