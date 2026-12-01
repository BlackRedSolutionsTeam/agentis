import { ArrowUpDown, Check, Grid2x2, List, Search, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Popover } from '@/shared/ui/Popover'
import { Segmented } from '@/shared/ui/Segmented'
import { cn } from '@/shared/ui/cn'
import { SORT_LABEL, SORT_OPTIONS, type DashboardSort, type DashboardView } from './dashboardParams'

const DEBOUNCE_MS = 150

interface ToolbarProps {
  query: string
  sort: DashboardSort
  view: DashboardView
  onQuery: (value: string) => void
  onSort: (value: DashboardSort) => void
  onView: (value: DashboardView) => void
  leading?: ReactNode
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

export function Toolbar({ query, sort, view, onQuery, onSort, onView, leading }: ToolbarProps) {
  const [text, setText] = useState(query)
  const [sortOpen, setSortOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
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

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || isTyping(event.target)) return
      event.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      {leading !== undefined && <div className="flex min-w-0 sm:max-w-64">{leading}</div>}
      <div className="relative min-w-0 flex-1">
        <Search
          size={15}
          className="text-text-3 pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="search"
          value={text}
          autoComplete="off"
          spellCheck={false}
          placeholder="Buscar workflow…"
          aria-label="Buscar workflow"
          onChange={(event) => {
            setText(event.target.value)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && text !== '') {
              event.preventDefault()
              event.stopPropagation()
              setText('')
            }
          }}
          className="bg-surface-2 border-border placeholder:text-text-3 h-11 w-full rounded-lg border pr-16 pl-9 text-base transition duration-(--dur-fast) ease-(--ease) hover:border-border-strong md:h-10 md:text-[13px] [&::-webkit-search-cancel-button]:hidden"
        />
        <span className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
          {text !== '' ? (
            <button
              type="button"
              aria-label="Limpar busca"
              onClick={() => {
                setText('')
                inputRef.current?.focus()
              }}
              className="text-text-3 hover:text-text grid size-8 place-items-center rounded-md pointer-coarse:size-11"
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : (
            <kbd className="text-text-3 border-border hidden rounded border px-1.5 text-[11px] md:inline">
              /
            </kbd>
          )}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Popover
          open={sortOpen}
          onOpenChange={setSortOpen}
          align="end"
          panelLabel="Ordenar por"
          className="w-60"
          trigger={
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={sortOpen}
              onClick={() => {
                setSortOpen((value) => !value)
              }}
              className="bg-surface-2 border-border hover:border-border-strong flex h-11 items-center gap-2 rounded-lg border px-3 text-[13px] transition-colors duration-(--dur-fast) md:h-10"
            >
              <ArrowUpDown size={14} className="text-text-3" aria-hidden="true" />
              <span className="max-w-40 truncate">{SORT_LABEL[sort]}</span>
            </button>
          }
        >
          <div role="listbox" aria-label="Ordenar por" className="flex flex-col gap-0.5">
            {SORT_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                role="option"
                aria-selected={option === sort}
                onClick={() => {
                  onSort(option)
                  setSortOpen(false)
                }}
                className={cn(
                  'hover:bg-surface-3 flex h-10 items-center justify-between rounded-md px-2.5 text-left text-[13px] transition-colors duration-(--dur-fast) pointer-coarse:h-11',
                  option === sort && 'text-agent',
                )}
              >
                {SORT_LABEL[option]}
                {option === sort && <Check size={14} aria-hidden="true" />}
              </button>
            ))}
          </div>
        </Popover>
        <Segmented
          label="Modo de exibição"
          value={view}
          onChange={onView}
          options={[
            {
              value: 'grid',
              label: 'Grade',
              icon: <Grid2x2 size={14} aria-hidden="true" />,
              hideLabel: true,
            },
            {
              value: 'list',
              label: 'Lista',
              icon: <List size={14} aria-hidden="true" />,
              hideLabel: true,
            },
          ]}
        />
      </div>
    </div>
  )
}
