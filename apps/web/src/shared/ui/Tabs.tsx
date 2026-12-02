import { motion } from 'motion/react'
import { useEffect, useId, useRef } from 'react'
import { SPRING } from '@/shared/motion'
import { cn } from './cn'

export interface TabItem<T extends string> {
  id: T
  label: string
  badge?: number
}

interface TabsProps<T extends string> {
  tabs: readonly TabItem<T>[]
  value: T
  onChange: (id: T) => void
  label: string
  className?: string
}

export function Tabs<T extends string>({ tabs, value, onChange, label, className }: TabsProps<T>) {
  const group = useId()
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const list = listRef.current
    const tab = list?.querySelector<HTMLElement>(`[data-tab="${value}"]`)
    if (list == null || tab == null) return
    const start =
      tab.getBoundingClientRect().left - list.getBoundingClientRect().left + list.scrollLeft
    const end = start + tab.offsetWidth
    if (start < list.scrollLeft) list.scrollLeft = start
    else if (end > list.scrollLeft + list.clientWidth) list.scrollLeft = end - list.clientWidth
  }, [value])

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const index = tabs.findIndex((tab) => tab.id === value)
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = tabs[(index + step + tabs.length) % tabs.length]
    if (next === undefined) return
    onChange(next.id)
    listRef.current
      ?.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)
      ?.focus({ preventScroll: true })
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        'border-border flex gap-0.5 overflow-x-auto border-b px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-12px),transparent)]',
        className,
      )}
    >
      {tabs.map((tab) => {
        const active = tab.id === value
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            data-tab={tab.id}
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => {
              onChange(tab.id)
            }}
            className={cn(
              'relative h-9 shrink-0 rounded-t-md px-2 text-[13px] font-medium transition-colors duration-(--dur-fast) ease-(--ease)',
              active ? 'text-text' : 'text-text-2 hover:text-text',
            )}
          >
            <span className="flex items-center gap-1.5">
              {tab.label}
              {tab.badge !== undefined && tab.badge > 0 && (
                <span className="bg-surface-3 text-text-2 tabular rounded-full px-1.5 text-[11px]">
                  {tab.badge}
                </span>
              )}
            </span>
            {active && (
              <motion.span
                layoutId={`${group}-indicator`}
                transition={SPRING.soft}
                className="bg-agent absolute inset-x-1 bottom-0 h-0.5 rounded-full"
              />
            )}
          </button>
        )
      })}
    </div>
  )
}
