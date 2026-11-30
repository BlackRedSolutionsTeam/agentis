import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useOutlet } from 'react-router'
import { Logo } from '@/shared/ui/Logo'
import { DURATION, EASE, useEffectsLevel, variants } from '@/shared/motion'
import { AuthStage } from './AuthStage'
import { authDirection } from './authRoutes'

export function AuthLayout() {
  const location = useLocation()
  const outlet = useOutlet()
  const reduced = useEffectsLevel() === 'reduced'
  const [nav, setNav] = useState<{ path: string; direction: 1 | -1 }>({
    path: location.pathname,
    direction: 1,
  })
  if (nav.path !== location.pathname) {
    setNav({ path: location.pathname, direction: authDirection(nav.path, location.pathname) })
  }
  const direction = nav.direction
  const contentRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | 'auto'>('auto')

  useLayoutEffect(() => {
    const element = contentRef.current
    if (element === null) return undefined
    const observer = new ResizeObserver(() => {
      setHeight(element.offsetHeight)
    })
    observer.observe(element)
    setHeight(element.offsetHeight)
    return () => {
      observer.disconnect()
    }
  }, [location.pathname])

  useEffect(() => {
    const field = contentRef.current?.querySelector<HTMLElement>('[data-autofocus]')
    field?.focus({ preventScroll: true })
  }, [location.pathname])

  const swap = reduced ? variants.reducedFade : variants.routeSwap(direction)

  return (
    <div className="bg-void relative min-h-full overflow-hidden lg:grid lg:h-full lg:grid-cols-[480px_1fr]">
      <div className="surface-backdrop" aria-hidden="true" />
      <div className="dot-grid" aria-hidden="true" />
      <div className="surface-vignette" aria-hidden="true" />
      <main className="relative z-10 flex min-h-full flex-col items-center justify-center px-4 py-8">
        <div className="mb-6 flex w-full max-w-[400px] flex-col gap-3">
          <div className="flex items-center gap-2 select-none">
            <Logo size={26} />
            <span className="font-display text-lg font-semibold tracking-tight">Agentis</span>
          </div>
          <p className="text-text-2 text-[13px] lg:hidden">
            Monte times de agentes e exporte para Claude Code, Codex, Cursor e Gemini CLI.
          </p>
        </div>
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{
            opacity: 1,
            y: 0,
            height,
            transition: {
              opacity: { duration: DURATION.slow, ease: EASE.standard },
              y: { duration: DURATION.slow, ease: EASE.standard },
              height: { duration: reduced ? 0 : DURATION.authHeight, ease: EASE.standard },
            },
          }}
          className="auth-card relative w-full max-w-[400px] overflow-hidden"
        >
          <AnimatePresence mode="popLayout" custom={direction} initial={false}>
            <motion.div
              key={location.pathname}
              ref={contentRef}
              variants={swap}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="w-full p-5 sm:p-8"
            >
              {outlet}
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </main>
      <div className="relative z-10">
        <AuthStage />
      </div>
    </div>
  )
}
