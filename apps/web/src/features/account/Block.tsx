import type { ReactNode } from 'react'
import { cn } from '@/shared/ui/cn'

interface BlockProps {
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  tone?: 'default' | 'danger'
}

export function Block({ title, description, children, footer, tone = 'default' }: BlockProps) {
  return (
    <section
      className={cn(
        'bg-surface-1 rounded-xl border',
        tone === 'danger' ? 'border-err/40' : 'border-border',
      )}
    >
      <div className="flex flex-col gap-4 p-5">
        <header>
          <h2
            className={cn('font-display text-base font-semibold', tone === 'danger' && 'text-err')}
          >
            {title}
          </h2>
          {description !== undefined && (
            <p className="text-text-2 mt-0.5 text-[13px]">{description}</p>
          )}
        </header>
        {children}
      </div>
      {footer !== undefined && (
        <footer className="border-border flex items-center justify-end gap-2 border-t px-5 py-3">
          {footer}
        </footer>
      )}
    </section>
  )
}
