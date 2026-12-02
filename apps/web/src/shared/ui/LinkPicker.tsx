import { AnimatePresence, motion } from 'motion/react'
import { Check, Plug, Plus, RefreshCw, X } from 'lucide-react'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { DURATION, EASE, SPRING } from '@/shared/motion'
import { cn } from './cn'
import { CONTROL_CLASS } from './Field'

export interface LinkOption {
  id: string
  label: string
  hint?: string
  warn?: string
}

interface LinkPickerProps {
  options: readonly LinkOption[]
  linkedIds: readonly string[]
  onToggle: (id: string) => void
  placeholder: string
  inputLabel: string
  emptyTitle: string
  emptyIcon?: ReactNode
  focusSeq?: number
  chipTone: 'agent' | 'skill'
  noOptionsLabel: string
  onFocusItem?: (id: string) => void
  action?: ReactNode
}

export function LinkPicker({
  options,
  linkedIds,
  onToggle,
  placeholder,
  inputLabel,
  emptyTitle,
  emptyIcon,
  focusSeq = 0,
  chipTone,
  noOptionsLabel,
  onFocusItem,
  action,
}: LinkPickerProps) {
  const inputId = useId()
  const listId = useId()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const linked = new Set(linkedIds)
  const normalized = query.trim().toLowerCase()
  const filtered = options.filter((option) => option.label.toLowerCase().includes(normalized))
  const linkedOptions = options.filter((option) => linked.has(option.id))
  const safeActive = Math.min(active, Math.max(0, filtered.length - 1))

  useEffect(() => {
    if (focusSeq > 0) document.getElementById(inputId)?.focus({ preventScroll: true })
  }, [focusSeq, inputId])

  function pick(option: LinkOption | undefined): void {
    if (option === undefined) return
    onToggle(option.id)
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActive(Math.min(safeActive + 1, filtered.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive(Math.max(safeActive - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      pick(filtered[safeActive])
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation()
      setOpen(false)
    }
  }

  const chipColor =
    chipTone === 'agent' ? 'text-agent border-agent/40' : 'text-skill border-skill/40'

  return (
    <div className="flex flex-col gap-3">
      {action !== undefined && <div className="flex justify-end">{action}</div>}
      <div className="flex flex-wrap gap-1.5" aria-live="polite">
        <AnimatePresence initial={false} mode="popLayout">
          {linkedOptions.map((option) => (
            <motion.span
              key={option.id}
              layout
              transition={SPRING.soft}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{
                opacity: 0,
                scale: 0.9,
                transition: { duration: DURATION.fast, ease: EASE.exit },
              }}
              className={cn(
                'bg-surface-2 inline-flex h-7 items-center gap-1 rounded-full border pr-1 pl-2.5 text-xs',
                chipColor,
              )}
            >
              <button
                type="button"
                className="text-text max-w-40 truncate hover:underline"
                onClick={() => {
                  onFocusItem?.(option.id)
                }}
              >
                {option.label}
              </button>
              <button
                type="button"
                aria-label={`Desligar ${option.label}`}
                onClick={() => {
                  onToggle(option.id)
                }}
                className="text-text-3 hover:text-err grid size-5 place-items-center rounded-full transition-colors duration-(--dur-fast)"
              >
                <X size={12} aria-hidden="true" />
              </button>
            </motion.span>
          ))}
        </AnimatePresence>
      </div>

      <AnimatePresence initial={false}>
        {linkedOptions.length === 0 && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: DURATION.base, ease: EASE.standard },
            }}
            exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
            className="text-text-3 border-border flex items-center gap-2 rounded-md border border-dashed px-3 py-3 text-xs"
          >
            {emptyIcon ?? <Plug size={16} aria-hidden="true" />}
            {emptyTitle}
          </motion.div>
        )}
      </AnimatePresence>

      {options.length === 0 ? (
        <p className="text-text-3 text-xs">{noOptionsLabel}</p>
      ) : (
        <div className="relative">
          <input
            id={inputId}
            role="combobox"
            aria-label={inputLabel}
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            type="text"
            autoComplete="off"
            value={query}
            placeholder={placeholder}
            onFocus={() => {
              setOpen(true)
            }}
            onBlur={() => {
              setOpen(false)
            }}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
              setOpen(true)
            }}
            onKeyDown={onKeyDown}
            className={cn(CONTROL_CLASS, 'h-8')}
          />
          <AnimatePresence>
            {open && (
              <motion.ul
                id={listId}
                role="listbox"
                aria-label={inputLabel}
                initial={{ opacity: 0, y: -4 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { duration: DURATION.base, ease: EASE.standard },
                }}
                exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
                className="bg-surface-3 shadow-float absolute inset-x-0 top-full z-30 mt-1 max-h-48 overflow-auto rounded-md p-1"
              >
                {filtered.length === 0 && (
                  <li className="text-text-3 px-2 py-2 text-xs">Nada encontrado.</li>
                )}
                {filtered.map((option, index) => (
                  <li
                    key={option.id}
                    role="option"
                    aria-selected={linked.has(option.id)}
                    onPointerDown={(event) => {
                      event.preventDefault()
                    }}
                    onClick={() => {
                      pick(option)
                    }}
                    onPointerEnter={() => {
                      setActive(index)
                    }}
                    className={cn(
                      'flex h-8 cursor-pointer items-center justify-between gap-2 rounded px-2 text-[13px] transition-colors duration-(--dur-fast)',
                      index === safeActive && 'bg-surface-2',
                    )}
                  >
                    <span className="truncate">{option.label}</span>
                    {option.warn !== undefined && !linked.has(option.id) && (
                      <span className="text-warn ml-auto flex shrink-0 items-center gap-1 text-[11px]">
                        <RefreshCw size={11} aria-hidden="true" />
                        {option.warn}
                      </span>
                    )}
                    {linked.has(option.id) ? (
                      <Check size={14} className="text-ok shrink-0" aria-label="Ligado" />
                    ) : (
                      <Plus size={14} className="text-text-3 shrink-0" aria-hidden="true" />
                    )}
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}
