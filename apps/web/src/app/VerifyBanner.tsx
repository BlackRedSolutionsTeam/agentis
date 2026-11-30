import { AnimatePresence, motion } from 'motion/react'
import { MailWarning, X } from 'lucide-react'
import { useState } from 'react'
import { authClient } from '@/features/auth'
import { errorMessage } from '@/shared/api/http'
import { useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { Spinner } from '@/shared/ui/Spinner'
import { toast } from '@/shared/ui/toastStore'

const DISMISS_KEY = 'agentis:v1:verify-banner-dismissed'

function readDismissed(): boolean {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

function writeDismissed(): void {
  try {
    window.sessionStorage.setItem(DISMISS_KEY, '1')
  } catch {
    return
  }
}

export function VerifyBanner() {
  const session = authClient.useSession()
  const reduced = useEffectsLevel() === 'reduced'
  const [dismissed, setDismissed] = useState(readDismissed)
  const [busy, setBusy] = useState(false)
  const user = session.data?.user
  const visible = user !== undefined && !user.emailVerified && !dismissed

  async function resend(): Promise<void> {
    if (user === undefined) return
    setBusy(true)
    try {
      const result = await authClient.sendVerificationEmail({
        email: user.email,
        callbackURL: '/app',
      })
      if (result.error !== null) throw new Error(result.error.message)
      toast('Enviamos um novo link de confirmação.', { kind: 'success' })
    } catch (cause) {
      toast(errorMessage(cause, 'Não foi possível reenviar agora.'), { kind: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="verify"
          variants={reduced ? variants.reducedFade : variants.bannerDrop}
          initial="hidden"
          animate="visible"
          exit="exit"
          role="status"
          className="bg-surface-2 border-warn/40 relative z-10 mx-4 mt-4 flex items-center gap-3 rounded-lg border px-3 py-2 text-[13px] md:mx-6"
        >
          <MailWarning size={16} className="text-warn shrink-0" aria-hidden="true" />
          <p className="min-w-0 flex-1">
            Confirme seu e-mail <span className="text-text-3">({user?.email})</span> para proteger a
            conta.
          </p>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => void resend()}
            className="h-9 pointer-coarse:h-11"
          >
            {busy && <Spinner size={14} />}
            Reenviar
          </Button>
          <button
            type="button"
            aria-label="Dispensar aviso"
            onClick={() => {
              writeDismissed()
              setDismissed(true)
            }}
            className="text-text-3 hover:text-text grid size-9 place-items-center rounded-md pointer-coarse:size-11"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
