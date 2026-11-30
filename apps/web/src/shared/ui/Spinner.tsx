import { LoaderCircle } from 'lucide-react'
import { cn } from './cn'

interface SpinnerProps {
  size?: number
  className?: string
}

export function Spinner({ size = 16, className }: SpinnerProps) {
  return (
    <LoaderCircle
      size={size}
      aria-hidden="true"
      className={cn('animate-spin motion-reduce:animate-none', className)}
    />
  )
}
