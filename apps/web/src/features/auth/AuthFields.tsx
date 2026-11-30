import { AnimatePresence, motion } from 'motion/react'
import { Check, CircleAlert, Eye, EyeOff } from 'lucide-react'
import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { DURATION, EASE, SPRING, useEffectsLevel } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { CONTROL_CLASS, FieldShell } from '@/shared/ui/Field'
import { Spinner } from '@/shared/ui/Spinner'
import { passwordRequirements, passwordStrength, type PasswordPolicy } from './authRules'
import type { Field } from './useField'

const INPUT_CLASS = cn(CONTROL_CLASS, 'h-10 text-base pointer-coarse:h-11 md:text-[13px]')

interface TextFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'id'
> {
  id: string
  label: string
  field: Field
  aside?: ReactNode
  hint?: string
  trailing?: ReactNode
}

export function TextField({ id, label, field, aside, hint, trailing, ...input }: TextFieldProps) {
  const describedBy =
    field.error === null ? (hint === undefined ? undefined : `${id}-hint`) : `${id}-error`
  return (
    <FieldShell
      label={label}
      htmlFor={id}
      error={field.error}
      {...(hint === undefined ? {} : { hint })}
      aside={aside}
    >
      <div className="relative">
        <input
          {...input}
          id={id}
          value={field.value}
          aria-invalid={field.error !== null}
          aria-describedby={describedBy}
          onChange={(event) => {
            field.onChange(event.target.value)
          }}
          onBlur={field.onBlur}
          className={cn(INPUT_CLASS, trailing !== undefined && 'pr-12')}
        />
        {trailing}
      </div>
    </FieldShell>
  )
}

interface PasswordFieldProps {
  id: string
  label: string
  field: Field
  autoComplete: 'current-password' | 'new-password'
  aside?: ReactNode
  autoFocus?: boolean
  match?: boolean
}

export function PasswordField({
  id,
  label,
  field,
  autoComplete,
  aside,
  autoFocus = false,
  match = false,
}: PasswordFieldProps) {
  const [shown, setShown] = useState(false)
  return (
    <TextField
      id={id}
      label={label}
      field={field}
      aside={aside}
      type={shown ? 'text' : 'password'}
      autoComplete={autoComplete}
      autoCapitalize="none"
      spellCheck={false}
      data-autofocus={autoFocus ? true : undefined}
      trailing={
        <span className="absolute inset-y-0 right-0 flex items-center">
          <AnimatePresence initial={false}>
            {match && (
              <motion.span
                key="match"
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1, transition: SPRING.snappy }}
                exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
                className="text-ok mr-1"
              >
                <Check size={16} aria-label="As senhas coincidem" />
              </motion.span>
            )}
          </AnimatePresence>
          <button
            type="button"
            aria-pressed={shown}
            aria-label={shown ? 'Ocultar senha' : 'Mostrar senha'}
            onClick={() => {
              setShown((value) => !value)
            }}
            className="text-text-3 hover:text-text grid size-10 place-items-center rounded-md transition-colors duration-(--dur-fast) ease-(--ease) pointer-coarse:size-11"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={shown ? 'off' : 'on'}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: DURATION.fast } }}
                exit={{ opacity: 0, transition: { duration: DURATION.fast } }}
              >
                {shown ? (
                  <EyeOff size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
              </motion.span>
            </AnimatePresence>
          </button>
        </span>
      }
    />
  )
}

const SEGMENT_COLOR = ['bg-err', 'bg-err', 'bg-warn', 'bg-ok', 'bg-ok'] as const

interface StrengthMeterProps {
  password: string
  policy: PasswordPolicy
}

export function StrengthMeter({ password, policy }: StrengthMeterProps) {
  const score = passwordStrength(password, policy)
  const requirements = passwordRequirements(password, policy)
  const color = SEGMENT_COLOR[score]
  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      <div className="flex gap-1.5" role="img" aria-label={`Força da senha: ${score} de 4`}>
        {[1, 2, 3, 4].map((segment) => (
          <span key={segment} className="bg-surface-3 h-1 flex-1 overflow-hidden rounded-full">
            <span
              className={cn(
                'block size-full origin-left transition-transform duration-(--dur-fast) ease-(--ease) motion-reduce:transition-none',
                color,
                score >= segment ? 'scale-x-100' : 'scale-x-0',
              )}
            />
          </span>
        ))}
      </div>
      <ul className="text-text-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {requirements.map((item) => (
          <li
            key={item.id}
            className={cn(
              'flex items-center gap-1.5 transition-colors duration-(--dur-fast)',
              item.met && 'text-ok',
            )}
          >
            <span className="grid size-3.5 place-items-center" aria-hidden="true">
              {item.met ? (
                <motion.span
                  initial={{ scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1, transition: { duration: DURATION.base } }}
                >
                  <Check size={13} strokeWidth={3} />
                </motion.span>
              ) : (
                <span className="bg-border-strong size-1.5 rounded-full" />
              )}
            </span>
            {item.label}
          </li>
        ))}
      </ul>
    </div>
  )
}

interface FormAlertProps {
  message: string | null
  tone?: 'error' | 'success'
  shakeKey?: number
  children?: ReactNode
}

export function FormAlert({ message, tone = 'error', shakeKey = 0, children }: FormAlertProps) {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <AnimatePresence initial={false}>
      {message !== null && (
        <motion.div
          key="alert"
          initial={{ opacity: 0, height: 0 }}
          animate={{
            opacity: 1,
            height: 'auto',
            transition: { duration: reduced ? 0.08 : DURATION.base, ease: EASE.standard },
          }}
          exit={{ opacity: 0, height: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
          className="overflow-hidden"
        >
          <div
            key={shakeKey}
            role={tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'flex items-start gap-2 rounded-md border px-3 py-2 text-[13px]',
              tone === 'error'
                ? 'border-err/40 bg-err/10 text-err shake'
                : 'border-ok/40 bg-ok/10 text-ok',
            )}
          >
            {tone === 'error' ? (
              <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            ) : (
              <Check size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1">
              <p>{message}</p>
              {children}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

interface SubmitButtonProps {
  busy: boolean
  idleLabel: string
  busyLabel: string
  disabled?: boolean
}

export function SubmitButton({ busy, idleLabel, busyLabel, disabled = false }: SubmitButtonProps) {
  const id = useId()
  return (
    <Button
      type="submit"
      variant="primary"
      aria-describedby={busy ? id : undefined}
      aria-disabled={busy || disabled}
      onClick={(event) => {
        if (busy || disabled) event.preventDefault()
      }}
      className="h-11 w-full text-sm"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={busy ? 'busy' : 'idle'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: DURATION.fast } }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast } }}
          className="flex items-center gap-2"
        >
          {busy && <Spinner size={16} />}
          <span id={id}>{busy ? busyLabel : idleLabel}</span>
        </motion.span>
      </AnimatePresence>
    </Button>
  )
}
