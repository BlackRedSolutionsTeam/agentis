import { useIsPresent } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { UNSAFE_LocationContext, useLocation, useNavigationType } from 'react-router'

export function PresenceLocation({ children }: { children: ReactNode }) {
  const location = useLocation()
  const navigationType = useNavigationType()
  const present = useIsPresent()
  const [held, setHeld] = useState({ location, navigationType })
  if (present && (held.location !== location || held.navigationType !== navigationType)) {
    setHeld({ location, navigationType })
  }
  return <UNSAFE_LocationContext.Provider value={held}>{children}</UNSAFE_LocationContext.Provider>
}
