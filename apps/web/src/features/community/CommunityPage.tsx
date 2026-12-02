import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { Clock, Search, Star, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import type { CommunitySort } from '@/shared/api/contract'
import { errorMessage } from '@/shared/api/http'
import { useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { ErrorBlock } from '@/shared/ui/ErrorBlock'
import { CONTROL_CLASS } from '@/shared/ui/Field'
import { Segmented } from '@/shared/ui/Segmented'
import { Spinner } from '@/shared/ui/Spinner'
import { useDelayedFlag } from '@/shared/ui/useDelayedFlag'
import {
  countLabel,
  parseCommunityParams,
  SORT_OPTIONS,
  writeCommunityParams,
} from './communityParams'
import { EmptyCommunity, LISTING_GRID, ListingSkeletons, NoListings } from './CommunityStates'
import { ImportDialog, type ImportTarget } from './ImportDialog'
import { ListingCard } from './ListingCard'
import { useCommunityList } from './useCommunity'

const DEBOUNCE_MS = 200

const SORT_ICON: Record<CommunitySort, ReactNode> = {
  stars: <Star size={13} aria-hidden="true" />,
  recent: <Clock size={13} aria-hidden="true" />,
}

function SearchField({ query, onQuery }: { query: string; onQuery: (value: string) => void }) {
  const [text, setText] = useState(query)
  const lastSent = useRef(query)

  useEffect(() => {
    if (query !== lastSent.current) {
      lastSent.current = query
      setText(query)
    }
  }, [query])

  useEffect(() => {
    if (text === lastSent.current) return undefined
    const timer = setTimeout(() => {
      lastSent.current = text
      onQuery(text)
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [text, onQuery])

  return (
    <div className="relative min-w-0 flex-1">
      <Search
        size={15}
        className="text-text-3 pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
        aria-hidden="true"
      />
      <input
        type="search"
        value={text}
        autoComplete="off"
        spellCheck={false}
        maxLength={100}
        placeholder="Buscar na comunidade…"
        aria-label="Buscar na comunidade"
        onChange={(event) => {
          setText(event.target.value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && text !== '') {
            event.stopPropagation()
            setText('')
          }
        }}
        className={cn(CONTROL_CLASS, 'h-11 pr-9 pl-9 text-base md:h-10 md:text-[13px]')}
      />
      {text !== '' && (
        <button
          type="button"
          aria-label="Limpar busca"
          onClick={() => {
            setText('')
          }}
          className="text-text-3 hover:text-text absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md transition-colors duration-(--dur-fast)"
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

export function CommunityPage() {
  const reduced = useEffectsLevel() === 'reduced'
  const [search, setSearch] = useSearchParams()
  const params = useMemo(() => parseCommunityParams(search), [search])
  const list = useCommunityList(params)
  const skeletonVisible = useDelayedFlag(list.isPending)
  const [importTarget, setImportTarget] = useState<ImportTarget | null>(null)

  const items = useMemo(() => list.data?.pages.flatMap((page) => page.items) ?? [], [list.data])
  const total = list.data?.pages[0]?.total ?? 0
  const searching = params.q.trim() !== ''

  const setQuery = useCallback(
    (value: string): void => {
      setSearch((current) => writeCommunityParams(current, { q: value }), { replace: true })
    },
    [setSearch],
  )

  function setSort(value: CommunitySort): void {
    setSearch((current) => writeCommunityParams(current, { sort: value }), { replace: true })
  }

  function body() {
    if (list.isPending) return <ListingSkeletons visible={skeletonVisible} />
    if (list.isError && items.length === 0) return null
    if (items.length === 0) {
      return searching ? (
        <NoListings
          query={params.q}
          onClear={() => {
            setQuery('')
          }}
        />
      ) : (
        <EmptyCommunity />
      )
    }
    return (
      <LayoutGroup>
        <div
          className={cn(
            LISTING_GRID,
            'transition-opacity duration-(--dur) ease-(--ease)',
            list.isPlaceholderData && 'opacity-70',
          )}
        >
          <AnimatePresence initial={false} mode="popLayout">
            {items.map((listing) => (
              <ListingCard
                key={listing.id}
                listing={listing}
                onImport={() => {
                  setImportTarget({ id: listing.id, name: listing.name })
                }}
              />
            ))}
          </AnimatePresence>
        </div>
      </LayoutGroup>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-(--content-max) min-w-0 flex-col gap-5 px-4 pt-6 pb-28 md:px-6 md:pb-6 lg:px-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Comunidade</h1>
        <p className="text-text-2 text-[13px]">
          Workflows que outras pessoas compartilharam. A cópia que você importa recebe as
          atualizações do autor.
        </p>
      </header>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchField query={params.q} onQuery={setQuery} />
        <Segmented
          label="Ordenar"
          value={params.sort}
          onChange={setSort}
          options={SORT_OPTIONS.map((option) => ({ ...option, icon: SORT_ICON[option.value] }))}
          className="self-start sm:self-auto"
        />
      </div>

      <AnimatePresence initial={false}>
        {list.data !== undefined && items.length > 0 && (
          <motion.p
            key="count"
            variants={reduced ? variants.reducedFade : variants.fade}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="text-text-3 -mt-2 text-xs"
            aria-live="polite"
          >
            {countLabel(total, 'workflow', 'workflows')}
          </motion.p>
        )}
      </AnimatePresence>

      {list.isError && (
        <ErrorBlock
          message={errorMessage(list.error, 'Não foi possível carregar a comunidade.')}
          retrying={list.isFetching}
          onRetry={() => {
            void list.refetch()
          }}
        />
      )}

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={list.isPending ? 'loading' : 'ready'}
          variants={reduced ? variants.reducedFade : variants.fade}
          initial="hidden"
          animate="visible"
          exit="exit"
        >
          {body()}
        </motion.div>
      </AnimatePresence>

      {list.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
            className="h-10 pointer-coarse:h-11"
          >
            {list.isFetchingNextPage && <Spinner size={14} />}
            Mostrar mais
          </Button>
        </div>
      )}

      <ImportDialog
        target={importTarget}
        onClose={() => {
          setImportTarget(null)
        }}
      />
    </div>
  )
}
