import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { cn } from './cn'
import { Tooltip } from './Tooltip'

type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger'

const VARIANT: Record<Variant, string> = {
  primary: 'bg-agent text-on-accent hover:brightness-110',
  accent: 'btn-accent text-text',
  secondary: 'bg-surface-3 text-text border border-border-strong hover:bg-surface-2',
  ghost: 'text-text-2 hover:bg-surface-3 hover:text-text',
  danger: 'bg-err/15 text-err border border-err/40 hover:bg-err/25',
}

const BASE =
  'inline-flex h-8 shrink-0 items-center justify-center gap-2 rounded-md px-3 text-[13px] font-[550] select-none transition duration-(--dur-fast) ease-(--ease) active:scale-[.98] disabled:pointer-events-none disabled:opacity-50'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  ref?: Ref<HTMLButtonElement>
}

export function Button({
  variant = 'secondary',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return <button type={type} className={cn(BASE, VARIANT[variant], className)} {...props} />
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  label: string
  shortcut?: string
  icon: ReactNode
  variant?: Variant
  tooltipSide?: 'top' | 'bottom'
  tooltipSuppressed?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function IconButton({
  label,
  shortcut,
  icon,
  variant = 'ghost',
  tooltipSide = 'bottom',
  tooltipSuppressed = false,
  className,
  type = 'button',
  ...props
}: IconButtonProps) {
  const tooltip = shortcut === undefined ? { label } : { label, shortcut }
  return (
    <Tooltip {...tooltip} side={tooltipSide} suppressed={tooltipSuppressed}>
      <button
        type={type}
        aria-label={label}
        className={cn(BASE, VARIANT[variant], 'w-8 px-0', className)}
        {...props}
      >
        {icon}
      </button>
    </Tooltip>
  )
}
