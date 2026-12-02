import { motion } from 'motion/react'
import { Globe } from 'lucide-react'
import { Link } from 'react-router'
import { DURATION, EASE, useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { Skeleton } from '@/shared/ui/Skeleton'

export const LISTING_GRID =
  'grid grid-cols-1 gap-4 min-[520px]:grid-cols-[repeat(auto-fill,minmax(260px,1fr))]'

export function ListingSkeletons({ visible }: { visible: boolean }) {
  return (
    <div
      aria-hidden={!visible}
      className={LISTING_GRID}
      style={{ opacity: visible ? 1 : 0, transition: `opacity ${DURATION.base}s` }}
    >
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="bg-surface-2 border-border overflow-hidden rounded-xl border">
          <Skeleton className="aspect-[16/9] w-full rounded-none" />
          <div className="flex flex-col gap-2 p-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function EmptyCommunity() {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <motion.div
      variants={reduced ? variants.reducedFade : variants.emptyState}
      initial="hidden"
      animate="visible"
      className="border-border-strong text-text-2 flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-14 text-center text-[13px]"
    >
      <Globe size={22} className="text-agent" aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <p className="text-text font-medium">Ainda não há workflows na comunidade.</p>
        <p>Compartilhe um dos seus pelo menu do cartão, em «Compartilhar na comunidade…».</p>
      </div>
      <Link
        to="/app"
        className="text-agent text-[13px] font-medium hover:underline focus-visible:underline"
      >
        Ir para os seus workflows
      </Link>
    </motion.div>
  )
}

export function NoListings({ query, onClear }: { query: string; onClear: () => void }) {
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
