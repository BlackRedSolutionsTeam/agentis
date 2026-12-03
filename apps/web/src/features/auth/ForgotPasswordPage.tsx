import { AnimatePresence, motion } from 'motion/react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '@/shared/ui/Button'
import { authClient } from './authClient'
import { FormAlert, SubmitButton, TextField } from './AuthFields'
import { AuthPage, LINK_CLASS } from './AuthPage'
import { describeAuthError } from './authErrors'
import { AUTH_PATHS } from './authRoutes'
import { validateEmail } from './authRules'
import { MAIL_FADE } from './mailMotion'
import { DevMailHint, EnvelopeDrawing, ResendRing } from './MailSent'
import { CaptchaBox } from './CaptchaBox'
import { captchaBlock, useCaptcha } from './useCaptcha'
import { useCooldown } from './useCooldown'
import { checkAll, useField } from './useField'

const RESEND_SECONDS = 60

export function ForgotPasswordPage() {
  const email = useField('', validateEmail)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const cooldown = useCooldown()
  const captcha = useCaptcha()

  async function send(): Promise<void> {
    const blocked = captchaBlock(captcha)
    if (blocked !== null) {
      setFailure(blocked)
      return
    }
    setBusy(true)
    setFailure(null)
    const result = await authClient.requestPasswordReset({
      email: email.value.trim(),
      redirectTo: AUTH_PATHS.reset,
      fetchOptions: { headers: captcha.headers() },
    })
    captcha.reset()
    setBusy(false)
    if (result.error !== null) {
      const problem = describeAuthError(result.error, 'reset')
      if (
        problem.kind === 'rate-limit' ||
        problem.kind === 'network' ||
        problem.kind === 'captcha'
      ) {
        setFailure(problem.message)
        return
      }
    }
    setSent(true)
    cooldown.start(RESEND_SECONDS)
  }

  function submit(event: FormEvent): void {
    event.preventDefault()
    if (busy) return
    if (!checkAll([{ id: 'forgot-email', field: email }])) return
    void send()
  }

  return (
    <AuthPage
      title="Esqueci a senha"
      subtitle={sent ? undefined : 'Informe o e-mail da conta e enviamos um link para redefinir.'}
      footer={
        <Link to={AUTH_PATHS.login} className={LINK_CLASS}>
          Voltar para entrar
        </Link>
      }
    >
      <AnimatePresence mode="wait" initial={false}>
        {sent ? (
          <motion.div key="sent" {...MAIL_FADE} className="flex flex-col items-start gap-4">
            <EnvelopeDrawing />
            <p className="text-text-2 text-[13px]" role="status">
              Se existir uma conta com este e-mail, enviamos um link para redefinir a senha.
            </p>
            <FormAlert message={failure} />
            <Button
              variant="secondary"
              disabled={cooldown.seconds > 0 || busy}
              onClick={() => {
                void send()
              }}
              className="h-10 pointer-coarse:h-11"
            >
              {cooldown.seconds > 0 && (
                <ResendRing seconds={cooldown.seconds} total={RESEND_SECONDS} />
              )}
              Reenviar
            </Button>
            <DevMailHint />
          </motion.div>
        ) : (
          <motion.form
            key="form"
            noValidate
            {...MAIL_FADE}
            onSubmit={submit}
            className="flex flex-col gap-4"
          >
            <FormAlert message={failure} />
            <TextField
              id="forgot-email"
              label="E-mail"
              field={email}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              data-autofocus
            />
            <SubmitButton busy={busy} idleLabel="Enviar link" busyLabel="Enviando…" />
            <DevMailHint />
          </motion.form>
        )}
      </AnimatePresence>
      <CaptchaBox enabled={captcha.enabled} attach={captcha.attach} />
    </AuthPage>
  )
}
