import type { Variants } from 'motion/react'
import { DURATION, EASE, SPRING } from './tokens'

export const fade: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: DURATION.base, ease: EASE.standard } },
  exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } },
}

export const crossfade: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: DURATION.slow, ease: EASE.standard } },
  exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } },
}

export const popIn: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: DURATION.base, ease: EASE.standard },
  },
  exit: { opacity: 0, scale: 0.96, transition: { duration: DURATION.fast, ease: EASE.exit } },
}

export const modal: Variants = {
  hidden: { opacity: 0, scale: 0.98 },
  visible: {
    opacity: 1,
    scale: 1,
    transition: { duration: DURATION.slow, ease: EASE.standard },
  },
  exit: { opacity: 0, scale: 0.98, transition: { duration: DURATION.base, ease: EASE.exit } },
}

export const backdrop: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: DURATION.slow, ease: EASE.standard } },
  exit: { opacity: 0, transition: { duration: DURATION.base, ease: EASE.exit } },
}

export const slideFromRight: Variants = {
  hidden: { opacity: 0, x: 440 },
  visible: { opacity: 1, x: 0, transition: SPRING.panel },
  exit: { opacity: 0, x: 440, transition: { duration: 0.16, ease: EASE.exit } },
}

export const toast: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.base, ease: EASE.standard } },
  exit: { opacity: 0, transition: { duration: 0.15, ease: EASE.exit } },
}

export const emptyState: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.base, ease: EASE.standard } },
  exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } },
}

export const reducedFade: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.08 } },
  exit: { opacity: 0, transition: { duration: 0.08 } },
}

export function routeSwap(direction: number): Variants {
  return {
    hidden: { opacity: 0, x: direction * 12 },
    visible: { opacity: 1, x: 0, transition: { duration: DURATION.base, ease: EASE.standard } },
    exit: {
      opacity: 0,
      x: -direction * 8,
      transition: { duration: DURATION.fast, ease: EASE.exit },
    },
  }
}

export const pageEnter: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.base, ease: EASE.standard } },
  exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } },
}

export const listItem: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: SPRING.node },
  exit: { opacity: 0, scale: 0.96, transition: { duration: 0.16, ease: EASE.exit } },
}

export const rowItem: Variants = {
  hidden: { opacity: 0, height: 0 },
  visible: {
    opacity: 1,
    height: 'auto',
    transition: { duration: DURATION.base, ease: EASE.standard },
  },
  exit: { opacity: 0, height: 0, transition: { duration: 0.16, ease: EASE.exit } },
}

export const bannerDrop: Variants = {
  hidden: { opacity: 0, y: -8 },
  visible: { opacity: 1, y: 0, transition: SPRING.panel },
  exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } },
}

export const sheetFromBottom: Variants = {
  hidden: { opacity: 0, y: '100%' },
  visible: { opacity: 1, y: 0, transition: SPRING.panel },
  exit: { opacity: 0, y: '100%', transition: { duration: 0.16, ease: EASE.exit } },
}

export const revealToken: Variants = {
  hidden: { opacity: 0, scale: 0.98 },
  visible: { opacity: 1, scale: 1, transition: { duration: DURATION.slow, ease: EASE.standard } },
  exit: { opacity: 0, scale: 0.98, transition: { duration: DURATION.fast, ease: EASE.exit } },
}
