import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Bot, Copy, FileText, Globe, Network } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import type { CommunityListingDetail } from '@/shared/api/contract'
import { errorMessage, isApiError } from '@/shared/api/http'
import { STAGGER, useEffectsLevel, variants } from '@/shared/motion'
import { AGENT_COLOR_HEX, SKILL_COLOR_HEX } from '@/shared/ui/agentVisuals'
import { CopyButton } from '@/shared/ui/CopyButton'
import { ErrorBlock } from '@/shared/ui/ErrorBlock'
import { GraphThumb } from '@/shared/ui/GraphThumb'
import { relativeTime } from '@/shared/ui/relativeTime'
import { RoleBadge } from '@/shared/ui/RoleBadge'
import { Skeleton } from '@/shared/ui/Skeleton'
import { toast } from '@/shared/ui/toastStore'
import { useDelayedFlag } from '@/shared/ui/useDelayedFlag'
import { useNow } from '@/shared/ui/useNow'
import { COMMUNITY_PATH, countLabel, listingUrl } from './communityParams'
import { ImportDialog, type ImportTarget } from './ImportDialog'
import { ListingAction } from './ListingAction'
import { StarButton } from './StarButton'
import { useCommunityListing } from './useCommunity'

const MINUTE_MS = 60_000

function BackLink() {
  return (
    <Link
      to={COMMUNITY_PATH}
      className="text-text-2 hover:text-text hover:bg-surface-3 -ml-2 inline-flex h-8 items-center gap-1.5 self-start rounded-md px-2 text-[13px] transition-colors duration-(--dur-fast) ease-(--ease) pointer-coarse:h-11"
    >
      <ArrowLeft size={15} aria-hidden="true" />
      Comunidade
    </Link>
  )
}

function Unavailable() {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <motion.div
      variants={reduced ? variants.reducedFade : variants.emptyState}
      initial="hidden"
      animate="visible"
      role="status"
      className="border-border-strong text-text-2 flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-14 text-center text-[13px]"
    >
      <Globe size={22} className="text-text-3" aria-hidden="true" />
      <p className="text-text font-medium">Este workflow não está disponível na comunidade.</p>
      <Link
        to={COMMUNITY_PATH}
        className="text-agent text-[13px] font-medium hover:underline focus-visible:underline"
      >
        Ver a comunidade
      </Link>
    </motion.div>
  )
}

function DetailSkeleton({ visible }: { visible: boolean }) {
  return (
    <div
      aria-hidden={!visible}
      className="flex flex-col gap-5 transition-opacity duration-(--dur) ease-(--ease)"
      style={{ opacity: visible ? 1 : 0 }}
    >
      <div className="grid gap-5 md:grid-cols-[minmax(0,320px)_1fr]">
        <Skeleton className="aspect-[16/10] w-full rounded-xl" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-9 w-1/2" />
        </div>
      </div>
      <Skeleton className="h-40 w-full" />
    </div>
  )
}

function Section({
  title,
  count,
  children,
}: {
  title: string
  count: number
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-text-3 flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] uppercase">
        {title}
        <span className="tabular">{count}</span>
      </h2>
      {children}
    </section>
  )
}

function ListingDetail({ listing }: { listing: CommunityListingDetail }) {
  const reduced = useEffectsLevel() === 'reduced'
  const now = useNow(MINUTE_MS)
  const [importTarget, setImportTarget] = useState<ImportTarget | null>(null)
  const item = reduced ? variants.reducedFade : variants.fade

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-5 md:grid-cols-[minmax(0,320px)_1fr]">
        <div className="bg-surface-1 border-border relative aspect-[16/10] w-full overflow-hidden rounded-xl border">
          <div className="dot-grid" aria-hidden="true" />
          <GraphThumb
            thumbnail={listing.thumbnail}
            className="absolute inset-0 size-full p-[10%]"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold tracking-tight break-words">
              {listing.name}
            </h1>
            <p className="text-text-3 text-[13px]">
              por <span className="text-text-2">{listing.author.name}</span> · atualizado{' '}
              {relativeTime(listing.updatedAt, now)}
            </p>
          </div>
          <p className="text-text-2 text-[13px] leading-relaxed whitespace-pre-line">
            {listing.description.trim() === '' ? 'Sem descrição.' : listing.description}
          </p>
          <p className="text-text-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="inline-flex items-center gap-1">
              <Bot size={12} aria-hidden="true" />
              {countLabel(listing.agentCount, 'agente', 'agentes')}
            </span>
            <span className="inline-flex items-center gap-1">
              <FileText size={12} aria-hidden="true" />
              {countLabel(listing.skillCount, 'skill', 'skills')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Network size={12} aria-hidden="true" />
              {countLabel(listing.delegationCount, 'delegação', 'delegações')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Copy size={12} aria-hidden="true" />
              {countLabel(listing.copyCount, 'cópia', 'cópias')}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <StarButton
              listingId={listing.id}
              name={listing.name}
              starred={listing.starredByMe}
              count={listing.starCount}
              mine={listing.mine}
            />
            <CopyButton
              label="Copiar link"
              variant="ghost"
              getText={() => listingUrl(window.location.origin, listing.id)}
              onFailed={() => {
                toast('Não foi possível copiar o link.', { kind: 'error' })
              }}
              className="pointer-coarse:h-11"
            />
            <ListingAction
              listing={listing}
              onImport={() => {
                setImportTarget({ id: listing.id, name: listing.name })
              }}
            />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Agentes" count={listing.agents.length}>
          <motion.ul
            initial="hidden"
            animate="visible"
            transition={{ staggerChildren: staggerFor(listing.agents.length, reduced) }}
            className="flex flex-col gap-2"
          >
            {listing.agents.map((agent, index) => (
              <motion.li
                key={`${agent.name}-${String(index)}`}
                variants={item}
                className="bg-surface-2 border-border flex flex-col gap-1 rounded-lg border px-3 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-display min-w-0 truncate text-[13px] font-semibold">
                    {agent.name}
                  </span>
                  <RoleBadge role={agent.role} accent={AGENT_COLOR_HEX.cyan} />
                </div>
                <p className="text-text-2 text-xs leading-snug">
                  {agent.description.trim() === '' ? 'Sem descrição.' : agent.description}
                </p>
              </motion.li>
            ))}
          </motion.ul>
        </Section>
        <Section title="Skills" count={listing.skills.length}>
          {listing.skills.length === 0 ? (
            <p className="text-text-3 text-xs">Nenhuma skill.</p>
          ) : (
            <motion.ul
              initial="hidden"
              animate="visible"
              transition={{ staggerChildren: staggerFor(listing.skills.length, reduced) }}
              className="flex flex-col gap-2"
            >
              {listing.skills.map((skill, index) => (
                <motion.li
                  key={`${skill.name}-${String(index)}`}
                  variants={item}
                  className="bg-surface-2 border-border flex flex-col gap-1 rounded-lg border px-3 py-2.5"
                >
                  <span
                    className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[12.5px] font-medium"
                    style={{ color: SKILL_COLOR_HEX }}
                  >
                    <FileText size={12} aria-hidden="true" />
                    <span className="truncate">{skill.name}</span>
                  </span>
                  <p className="text-text-2 text-xs leading-snug">
                    {skill.description.trim() === '' ? 'Sem descrição.' : skill.description}
                  </p>
                </motion.li>
              ))}
            </motion.ul>
          )}
        </Section>
      </div>

      <ImportDialog
        target={importTarget}
        onClose={() => {
          setImportTarget(null)
        }}
      />
    </div>
  )
}

function staggerFor(count: number, reduced: boolean): number {
  return reduced || count > STAGGER.maxItems ? 0 : STAGGER.listStepMs / 1000
}

function isUnavailable(cause: unknown): boolean {
  return isApiError(cause, 'not_found') || isApiError(cause, 'validation_failed')
}

export function ListingPage() {
  const reduced = useEffectsLevel() === 'reduced'
  const { listingId = '' } = useParams()
  const listing = useCommunityListing(listingId)
  const skeletonVisible = useDelayedFlag(listing.isPending)
  const unavailable = listing.isError && isUnavailable(listing.error)
  const state =
    listing.data !== undefined
      ? 'ready'
      : unavailable
        ? 'missing'
        : listing.isError
          ? 'error'
          : 'loading'

  return (
    <div className="mx-auto flex w-full max-w-(--content-max) min-w-0 flex-col gap-4 px-4 pt-6 pb-28 md:px-6 md:pb-6 lg:px-8">
      <BackLink />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={state}
          variants={reduced ? variants.reducedFade : variants.fade}
          initial="hidden"
          animate="visible"
          exit="exit"
        >
          {state === 'ready' && listing.data !== undefined && (
            <ListingDetail listing={listing.data} />
          )}
          {state === 'missing' && <Unavailable />}
          {state === 'error' && (
            <ErrorBlock
              message={errorMessage(listing.error, 'Não foi possível carregar este workflow.')}
              retrying={listing.isFetching}
              onRetry={() => {
                void listing.refetch()
              }}
            />
          )}
          {state === 'loading' && <DetailSkeleton visible={skeletonVisible} />}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
