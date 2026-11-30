import { AnimatePresence, motion } from 'motion/react'
import {
  Plug,
  ShieldCheck,
  Link2,
  Monitor,
  TriangleAlert,
  User,
  type LucideIcon,
} from 'lucide-react'
import { NavLink, Navigate, useParams } from 'react-router'
import { ConnectAiPage } from '@/features/mcp-tokens'
import { SPRING, useEffectsLevel } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { ConnectionsSection } from './ConnectionsSection'
import { DangerSection } from './DangerSection'
import { ProfileSection } from './ProfileSection'
import { SecuritySection } from './SecuritySection'
import { SessionsSection } from './SessionsSection'
import { sectionFrom, type AccountSection } from './accountSections'

const NAV: readonly { id: AccountSection; label: string; icon: LucideIcon }[] = [
  { id: 'perfil', label: 'Perfil', icon: User },
  { id: 'seguranca', label: 'Segurança', icon: ShieldCheck },
  { id: 'conexoes', label: 'Contas ligadas', icon: Link2 },
  { id: 'sessoes', label: 'Sessões', icon: Monitor },
  { id: 'ia', label: 'Conectar IA', icon: Plug },
  { id: 'perigo', label: 'Zona de perigo', icon: TriangleAlert },
]

function SectionBody({ section }: { section: AccountSection }) {
  switch (section) {
    case 'perfil':
      return <ProfileSection />
    case 'seguranca':
      return <SecuritySection />
    case 'conexoes':
      return <ConnectionsSection />
    case 'sessoes':
      return <SessionsSection />
    case 'ia':
      return <ConnectAiPage />
    default:
      return <DangerSection />
  }
}

export function AccountPage() {
  const { secao } = useParams()
  const reduced = useEffectsLevel() === 'reduced'
  const section = sectionFrom(secao)
  if (section === null) return <Navigate to="/app/conta" replace />

  return (
    <div className="mx-auto flex w-full max-w-(--content-max) flex-col gap-4 px-4 py-6 md:px-6 lg:flex-row lg:gap-12 lg:px-8">
      <nav
        aria-label="Seções da conta"
        className="no-scrollbar -mx-4 flex snap-x gap-1 overflow-x-auto px-4 lg:sticky lg:top-6 lg:mx-0 lg:w-55 lg:shrink-0 lg:flex-col lg:self-start lg:overflow-visible lg:px-0"
      >
        {NAV.map((item) => {
          const Icon = item.icon
          const active = item.id === section
          return (
            <NavLink
              key={item.id}
              to={item.id === 'perfil' ? '/app/conta' : `/app/conta/${item.id}`}
              end
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex h-10 shrink-0 snap-start items-center gap-2 rounded-lg px-3 text-[13px] font-medium whitespace-nowrap transition-colors duration-(--dur-fast) ease-(--ease) pointer-coarse:h-11',
                active ? 'text-text' : 'text-text-2 hover:text-text',
              )}
            >
              {active && (
                <motion.span
                  layoutId="account-ind"
                  transition={SPRING.soft}
                  className="bg-surface-3 absolute inset-0 rounded-lg"
                />
              )}
              <Icon size={15} className="relative" aria-hidden="true" />
              <span className="relative">{item.label}</span>
            </NavLink>
          )
        })}
      </nav>
      <div className="min-w-0 max-w-[720px] flex-1">
        <h1 className="sr-only">Conta</h1>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={section}
            initial={{ opacity: 0, y: reduced ? 0 : 4 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.15 } }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
          >
            <SectionBody section={section} />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
