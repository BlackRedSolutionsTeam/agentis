import { CircleAlert } from 'lucide-react'
import { Button } from './Button'
import { Spinner } from './Spinner'

interface ErrorBlockProps {
  message: string
  retrying: boolean
  onRetry: () => void
}

export function ErrorBlock({ message, retrying, onRetry }: ErrorBlockProps) {
  return (
    <div
      role="alert"
      className="border-err/40 bg-err/10 text-err flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-[13px]"
    >
      <CircleAlert size={16} aria-hidden="true" />
      <p className="min-w-0 flex-1">{message}</p>
      <Button variant="secondary" onClick={onRetry} disabled={retrying}>
        {retrying && <Spinner size={14} />}
        Tentar de novo
      </Button>
    </div>
  )
}
