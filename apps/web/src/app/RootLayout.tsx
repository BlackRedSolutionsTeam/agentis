import { QueryClientProvider } from '@tanstack/react-query'
import { AnimatePresence, LayoutGroup, MotionConfig, motion, type Variants } from 'motion/react'
import { useLocation, useOutlet } from 'react-router'
import { DURATION, EASE, useEffectsLevel, useMotionAttribute, variants } from '@/shared/motion'
import { ConfirmHost } from '@/shared/ui/ConfirmHost'
import { useLayerEscape } from '@/shared/ui/layerStore'
import { Toaster } from '@/shared/ui/Toaster'
import { routeGroupOf, type RouteGroup } from './appNav'
import { PresenceLocation } from './PresenceLocation'
import { queryClient } from './queryClient'

const CANVAS_GROUP: Variants = {
  hidden: { opacity: 1 },
  visible: { opacity: 1 },
  exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } },
}

function variantsFor(group: RouteGroup, reduced: boolean): Variants {
  if (reduced) return variants.reducedFade
  return group === 'canvas' ? CANVAS_GROUP : variants.crossfade
}

export function RootLayout() {
  const location = useLocation()
  const outlet = useOutlet()
  const reduced = useEffectsLevel() === 'reduced'
  const group = routeGroupOf(location.pathname)
  useLayerEscape()
  useMotionAttribute()

  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <LayoutGroup>
          <div className="relative h-full">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={group}
                variants={variantsFor(group, reduced)}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="h-full w-full"
              >
                <PresenceLocation>{outlet}</PresenceLocation>
              </motion.div>
            </AnimatePresence>
          </div>
        </LayoutGroup>
        <ConfirmHost />
        <Toaster placement={group === 'canvas' ? 'canvas' : 'app'} />
      </QueryClientProvider>
    </MotionConfig>
  )
}
