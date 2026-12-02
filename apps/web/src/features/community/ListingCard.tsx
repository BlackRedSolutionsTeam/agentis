import { motion } from 'motion/react'
import { Bot, Copy, FileText } from 'lucide-react'
import { Link } from 'react-router'
import type { CommunityListing } from '@/shared/api/contract'
import { SPRING, useEffectsLevel, variants } from '@/shared/motion'
import { GraphThumb } from '@/shared/ui/GraphThumb'
import { countLabel, listingPath } from './communityParams'
import { ListingAction } from './ListingAction'
import { StarButton } from './StarButton'

interface ListingCardProps {
  listing: CommunityListing
  onImport: () => void
}

function Stat({ icon: Icon, value, label }: { icon: typeof Bot; value: number; label: string }) {
  return (
    <span
      title={`${value} ${label}`}
      className="bg-surface-1 text-text-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]"
    >
      <Icon size={11} aria-hidden="true" />
      <span className="tabular">{value}</span>
      <span className="sr-only">{label}</span>
    </span>
  )
}

export function ListingCard({ listing, onImport }: ListingCardProps) {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <motion.article
      layout
      variants={reduced ? variants.reducedFade : variants.listItem}
      initial="hidden"
      animate="visible"
      exit="exit"
      transition={{ layout: SPRING.soft }}
      data-listing-id={listing.id}
      className="group bg-surface-2 border-border shadow-node relative flex flex-col rounded-xl border transition duration-(--dur-fast) ease-(--ease) focus-within:border-[color-mix(in_srgb,var(--color-agent)_55%,var(--color-border))] pointer-fine:hover:-translate-y-px pointer-fine:hover:border-[color-mix(in_srgb,var(--color-agent)_55%,var(--color-border))]"
    >
      <Link
        to={listingPath(listing.id)}
        aria-label={`Ver ${listing.name}`}
        className="focus-visible:outline-focus absolute inset-0 z-10 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2"
      />
      <div className="bg-surface-1 relative aspect-[16/9] w-full overflow-hidden rounded-t-xl border-b border-(--color-border)">
        <div className="dot-grid" aria-hidden="true" />
        <GraphThumb thumbnail={listing.thumbnail} className="absolute inset-0 size-full p-[10%]" />
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="min-w-0">
          <h3 className="font-display truncate text-sm font-semibold">{listing.name}</h3>
          <p className="text-text-3 truncate text-xs">por {listing.author.name}</p>
        </div>
        <p className="text-text-2 line-clamp-2 min-h-[2lh] text-[12.5px] leading-snug">
          {listing.description.trim() === '' ? 'Sem descrição.' : listing.description}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Stat icon={Bot} value={listing.agentCount} label="agentes" />
          <Stat icon={FileText} value={listing.skillCount} label="skills" />
          <span
            title={countLabel(listing.copyCount, 'cópia', 'cópias')}
            className="text-text-3 inline-flex items-center gap-1 text-[11px]"
          >
            <Copy size={11} aria-hidden="true" />
            <span className="tabular">{countLabel(listing.copyCount, 'cópia', 'cópias')}</span>
          </span>
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <StarButton
            listingId={listing.id}
            name={listing.name}
            starred={listing.starredByMe}
            count={listing.starCount}
            mine={listing.mine}
          />
          <ListingAction listing={listing} onImport={onImport} />
        </div>
      </div>
    </motion.article>
  )
}
