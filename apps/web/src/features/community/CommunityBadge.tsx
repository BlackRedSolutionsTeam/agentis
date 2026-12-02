import { AnimatePresence, motion } from 'motion/react'
import { Globe, Snowflake, Users } from 'lucide-react'
import type { CommunityRef } from '@/shared/api/contract'
import { useEffectsLevel, variants } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { badgeOf, type CommunityBadgeKind } from './communityParams'

const BADGE: Record<
  CommunityBadgeKind,
  { label: string; title: string; icon: typeof Globe; className: string }
> = {
  shared: {
    label: 'Na comunidade',
    title: 'Compartilhado com a comunidade Agentis',
    icon: Globe,
    className: 'bg-agent/12 text-agent border-agent/35',
  },
  following: {
    label: 'Da comunidade',
    title: 'Cópia da comunidade: recebe as atualizações do autor',
    icon: Users,
    className: 'bg-skill/12 text-skill border-skill/35',
  },
  frozen: {
    label: 'Congelada',
    title: 'Cópia da comunidade: o autor parou de compartilhar',
    icon: Snowflake,
    className: 'bg-surface-3 text-text-2 border-border-strong',
  },
}

interface CommunityBadgeProps {
  community: CommunityRef | null | undefined
  className?: string
}

export function CommunityBadge({ community, className }: CommunityBadgeProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const kind = badgeOf(community)
  return (
    <AnimatePresence mode="wait" initial={false}>
      {kind !== null && <Badge key={kind} kind={kind} reduced={reduced} className={className} />}
    </AnimatePresence>
  )
}

interface BadgeProps {
  kind: CommunityBadgeKind
  reduced: boolean
  className: string | undefined
}

function Badge({ kind, reduced, className }: BadgeProps) {
  const badge = BADGE[kind]
  const Icon = badge.icon
  return (
    <motion.span
      variants={reduced ? variants.reducedFade : variants.popIn}
      initial="hidden"
      animate="visible"
      exit="exit"
      title={badge.title}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        badge.className,
        className,
      )}
    >
      <Icon size={11} aria-hidden="true" />
      {badge.label}
    </motion.span>
  )
}
