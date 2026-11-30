import { useState } from 'react'

export interface Draft {
  draft: string
  error: string | null
  focused: boolean
  change: (next: string) => void
  focus: () => void
  blur: () => void
}

export function useDraft(value: string, commit: (next: string) => string | null): Draft {
  const [draft, setDraft] = useState(value)
  const [previous, setPrevious] = useState(value)
  const [focused, setFocused] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (value !== previous) {
    setPrevious(value)
    if (!focused) {
      setDraft(value)
      setError(null)
    }
  }

  return {
    draft,
    error,
    focused,
    change: (next) => {
      setDraft(next)
      setError(commit(next))
    },
    focus: () => {
      setFocused(true)
    },
    blur: () => {
      setFocused(false)
      setDraft(value)
      setError(null)
    },
  }
}
