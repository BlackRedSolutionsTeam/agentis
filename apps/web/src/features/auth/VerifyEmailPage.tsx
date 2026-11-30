import { motion } from 'motion/react'
import { Check, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { DURATION, EASE } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { Spinner } from '@/shared/ui/Spinner'
import { authClient } from './authClient'
import { FormAlert } from './AuthFields'
import { AuthPage, LINK_CLASS } from './AuthPage'
import { describeAuthError } from './authErrors'
import { AUTH_PATHS } from './authRoutes'
import { DevMailHint, EnvelopeDrawing, ResendRing } from './MailSent'
import { useCooldown } from './useCooldown'

const RESEND_SECONDS = 60
const REDIRECT_MS = 1200

type Phase = 'waiting' | 'verifying' | 'done' | 'failed'

function readToken(): string | null {
  return new URLSearchParams(window.location.search).get('token')
}

function emailFromState(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('email' in state)) return null
  return typeof state.email === 'string' ? state.email : null
}

export function VerifyEmailPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const session = authClient.useSession()
  const [token] = useState(readToken)
  const [phase, setPhase] = useState<Phase>(token === null ? 'waiting' : 'verifying')
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const cooldown = useCooldown()
  const started = useRef(false)
  const email = emailFromState(location.state) ?? session.data?.user.email ?? null

  useEffect(() => {
    if (window.location.search !== '') {
      window.history.replaceState(window.history.state, '', window.location.pathname)
    }
  }, [])

  useEffect(() => {
    if (token === null || started.current) return
    started.current = true
    void authClient.verifyEmail({ query: { token } }).then(async (result) => {
      if (result.error !== null) {
        setPhase('failed')
        return
      }
      await session.refetch()
      setPhase('done')
    })
  }, [token, session])

  useEffect(() => {
    if (phase !== 'done') return undefined
    const timer = setTimeout(() => {
      void navigate('/app', { replace: true })
    }, REDIRECT_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [phase, navigate])

  async function resend(): Promise<void> {
    if (email === null) {
      void navigate(AUTH_PATHS.login)
      return
    }
    setBusy(true)
    setFailure(null)
    const result = await authClient.sendVerificationEmail({ email, callbackURL: '/app' })
    setBusy(false)
    if (result.error !== null) {
      setFailure(describeAuthError(result.error, 'verify').message)
      return
    }
    setNotice('Enviamos um novo link.')
    cooldown.start(RESEND_SECONDS)
  }

  if (phase === 'verifying') {
    return (
      <AuthPage title="Confirmando seu e-mail">
        <div className="text-text-2 flex items-center gap-3 text-[13px]" role="status">
          <Spinner size={20} className="text-agent" />
          Só um instante…
        </div>
      </AuthPage>
    )
  }

  if (phase === 'done') {
    return (
      <AuthPage title="E-mail confirmado">
        <div className="flex flex-col items-start gap-4">
          <svg
            width="48"
            height="48"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="text-ok"
          >
            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.6" />
            <motion.path
              d="m7.5 12.5 3 3 6-6.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0 }}
              animate={{
                pathLength: 1,
                transition: { duration: DURATION.base, ease: EASE.standard },
              }}
            />
          </svg>
          <p className="text-text-2 text-[13px]" role="status">
            Tudo certo. Levando você para o painel.
          </p>
          <Button
            variant="primary"
            data-autofocus
            onClick={() => {
              void navigate('/app', { replace: true })
            }}
            className="h-11 w-full text-sm"
          >
            <Check size={16} aria-hidden="true" />
            Continuar
          </Button>
        </div>
      </AuthPage>
    )
  }

  const failed = phase === 'failed'

  return (
    <AuthPage
      title={failed ? 'Link expirado' : 'Confirme seu e-mail'}
      footer={
        <Link to={AUTH_PATHS.login} className={LINK_CLASS}>
          Voltar para entrar
        </Link>
      }
    >
      <div className="flex flex-col items-start gap-4">
        {failed ? (
          <TriangleAlert size={36} className="text-warn" aria-hidden="true" />
        ) : (
          <EnvelopeDrawing />
        )}
        <p className="text-text-2 text-[13px]" role="status">
          {failed
            ? 'Esse link não vale mais. Peça um novo para confirmar o e-mail.'
            : email === null
              ? 'Enviamos um link de confirmação para o seu e-mail.'
              : `Enviamos um link para ${email}.`}
        </p>
        <FormAlert message={notice} tone="success" />
        <FormAlert message={failure} />
        <Button
          variant={failed ? 'primary' : 'secondary'}
          data-autofocus
          disabled={cooldown.seconds > 0 || busy}
          onClick={() => {
            void resend()
          }}
          className="h-10 pointer-coarse:h-11"
        >
          {busy ? (
            <Spinner size={14} />
          ) : (
            cooldown.seconds > 0 && <ResendRing seconds={cooldown.seconds} total={RESEND_SECONDS} />
          )}
          {failed ? 'Enviar novo link' : 'Reenviar e-mail'}
        </Button>
        {!failed && (
          <Link to={AUTH_PATHS.signUp} className={`${LINK_CLASS} text-xs`}>
            Usar outro e-mail
          </Link>
        )}
        <DevMailHint />
      </div>
    </AuthPage>
  )
}
