import { motion } from 'motion/react'
import { useId, type ReactNode } from 'react'
import { SPRING } from '@/shared/motion'
import { cn } from './cn'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
  hideLabel?: boolean
}

interface SegmentedProps<T extends string> {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  className?: string
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: SegmentedProps<T>) {
  const group = useId()
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn('bg-surface-2 border-border inline-flex rounded-lg border p-0.5', className)}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={option.hideLabel === true ? option.label : undefined}
            title={option.hideLabel === true ? option.label : undefined}
            onClick={() => {
              onChange(option.value)
            }}
            className={cn(
              'relative inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors duration-(--dur-fast) ease-(--ease) pointer-coarse:h-11',
              active ? 'text-text' : 'text-text-2 hover:text-text',
            )}
          >
            {active && (
              <motion.span
                layoutId={`${group}-pill`}
                transition={SPRING.soft}
                className="bg-surface-3 absolute inset-0 rounded-md"
              />
            )}
            <span className="relative flex items-center gap-1.5">
              {option.icon}
              {option.hideLabel !== true && option.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
