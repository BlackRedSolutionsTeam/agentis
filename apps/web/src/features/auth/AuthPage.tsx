import type { ReactNode } from 'react'

interface AuthPageProps {
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
}

export function AuthPage({ title, subtitle, children, footer }: AuthPageProps) {
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {subtitle !== undefined && <p className="text-text-2 text-[13px]">{subtitle}</p>}
      </header>
      {children}
      {footer !== undefined && <p className="text-text-2 text-center text-[13px]">{footer}</p>}
    </div>
  )
}

export const LINK_CLASS =
  'text-agent font-semibold underline-offset-2 hover:underline rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'
