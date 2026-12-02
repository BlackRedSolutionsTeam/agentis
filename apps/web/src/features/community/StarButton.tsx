import { AnimatePresence, motion } from 'motion/react'
import { Star } from 'lucide-react'
import { DURATION, EASE, SPRING } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { useStar } from './useCommunity'

interface StarButtonProps {
  listingId: string
  name: string
  starred: boolean
  count: number
  mine: boolean
  className?: string
}

export function StarButton({ listingId, name, starred, count, mine, className }: StarButtonProps) {
  const star = useStar()
  const label = mine
    ? `${count} ${count === 1 ? 'estrela' : 'estrelas'} em ${name}`
    : starred
      ? `Tirar estrela de ${name}`
      : `Dar estrela em ${name}`
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={mine ? undefined : starred}
      disabled={mine}
      title={mine ? 'Você não dá estrela no seu próprio workflow' : undefined}
      onClick={() => {
        star.mutate({ listingId, starred: !starred })
      }}
      className={cn(
        'border-border text-text-2 relative z-20 inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition duration-(--dur-fast) ease-(--ease) active:scale-[.97] pointer-coarse:h-11',
        'hover:text-text hover:border-border-strong disabled:cursor-default disabled:active:scale-100',
        starred && 'border-warn/50 text-warn hover:text-warn',
        className,
      )}
    >
      <Star
        size={14}
        aria-hidden="true"
        className={cn(
          'transition-[fill] duration-(--dur-fast) ease-(--ease)',
          starred ? 'fill-current' : 'fill-transparent',
        )}
      />
      <span className="tabular inline-flex overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={count}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0, transition: SPRING.snappy }}
            exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
            className="inline-block"
          >
            {count}
          </motion.span>
        </AnimatePresence>
      </span>
    </button>
  )
}
