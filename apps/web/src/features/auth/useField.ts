import { useCallback, useState } from 'react'

export interface Field {
  value: string
  error: string | null
  onChange: (next: string) => void
  onBlur: () => void
  check: () => boolean
  setError: (message: string | null) => void
  reset: () => void
}

export function useField(initial: string, validate: (value: string) => string | null): Field {
  const [value, setValue] = useState(initial)
  const [error, setError] = useState<string | null>(null)

  const onChange = useCallback(
    (next: string) => {
      setValue(next)
      if (error !== null) setError(validate(next))
    },
    [error, validate],
  )

  const onBlur = useCallback(() => {
    if (value !== '') setError(validate(value))
  }, [value, validate])

  const check = useCallback((): boolean => {
    const message = validate(value)
    setError(message)
    return message === null
  }, [value, validate])

  const reset = useCallback(() => {
    setValue(initial)
    setError(null)
  }, [initial])

  return { value, error, onChange, onBlur, check, setError, reset }
}

export function checkAll(fields: readonly { id: string; field: Field }[]): boolean {
  const results = fields.map((entry) => ({ id: entry.id, ok: entry.field.check() }))
  const firstInvalid = results.find((entry) => !entry.ok)
  if (firstInvalid === undefined) return true
  document.getElementById(firstInvalid.id)?.focus({ preventScroll: false })
  return false
}
