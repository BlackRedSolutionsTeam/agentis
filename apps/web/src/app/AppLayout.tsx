import { AnimatePresence, motion } from 'motion/react'
import { Globe, House, Megaphone, Plug, Plus, Radio, User, type LucideIcon } from 'lucide-react'
import { Link, NavLink, useLocation, useNavigate, useOutlet } from 'react-router'
import { UserMenu } from '@/features/account'
import {
  parseProjectFilter,
  projectFilterPath,
  ProjectDialogs,
  ProjectNav,
  writeProjectFilter,
  type ProjectFilter,
} from '@/features/projects'
import { SPRING, useEffectsLevel, variants } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { DESKTOP_QUERY, TABLET_QUERY, useMediaQuery } from '@/shared/ui/useMediaQuery'
import { Tooltip } from '@/shared/ui/Tooltip'
import { useOnline } from '@/shared/ui/useOnline'
import { navKeyOf, pageKeyOf, type NavKey } from './appNav'
import { Logo } from '@/shared/ui/Logo'
import { PresenceLocation } from './PresenceLocation'
import { VerifyBanner } from './VerifyBanner'

interface NavItem {
  key: NavKey
  label: string
  to: string
  icon: LucideIcon
}

const ITEMS: readonly NavItem[] = [
  { key: 'inicio', label: 'Início', to: '/app', icon: House },
  { key: 'aovivo', label: 'Ao vivo', to: '/app/ao-vivo', icon: Radio },
  { key: 'novidades', label: 'Novidades', to: '/app/novidades', icon: Megaphone },
  { key: 'comunidade', label: 'Comunidade', to: '/app/comunidade', icon: Globe },
  { key: 'ia', label: 'Conectar IA', to: '/app/conta/ia', icon: Plug },
  { key: 'conta', label: 'Conta', to: '/app/conta', icon: User },
]

const BOTTOM_ITEMS = ITEMS.filter((item) => item.key !== 'novidades')

function projectFilterOf(pathname: string, search: string): ProjectFilter | null {
  return pathname === '/app' ? parseProjectFilter(new URLSearchParams(search)) : null
}

function activeKeyOf(pathname: string, search: string): NavKey | null {
  const key = navKeyOf(pathname)
  if (key !== 'inicio') return key
  return projectFilterOf(pathname, search)?.kind === 'all' ? key : null
}

interface SideLinkProps {
  item: NavItem
  active: boolean
  rail: boolean
}

function SideLink({ item, active, rail }: SideLinkProps) {
  const Icon = item.icon
  const link = (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex h-10 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors duration-(--dur-fast) ease-(--ease)',
        rail && 'justify-center px-0',
        active ? 'text-text' : 'text-text-2 hover:text-text',
      )}
    >
      {active && (
        <motion.span
          layoutId="nav-ind"
          transition={SPRING.soft}
          className="bg-surface-3 absolute inset-0 rounded-lg"
        />
      )}
      <Icon size={17} className="relative" aria-hidden="true" />
      <span className={cn('relative', rail && 'sr-only')}>{item.label}</span>
    </Link>
  )
  return rail ? (
    <Tooltip label={item.label} side="bottom">
      {link}
    </Tooltip>
  ) : (
    link
  )
}

function Sidebar({ rail }: { rail: boolean }) {
  const location = useLocation()
  const navigate = useNavigate()
  const online = useOnline()
  const active = activeKeyOf(location.pathname, location.search)
  const filter = projectFilterOf(location.pathname, location.search)

  function selectProject(next: ProjectFilter): void {
    const current = new URLSearchParams(filter === null ? '' : location.search)
    const search = writeProjectFilter(current, next).toString()
    void navigate(search === '' ? '/app' : `/app?${search}`)
  }

  return (
    <aside
      className={cn(
        'bg-surface-1 border-border flex min-h-0 shrink-0 flex-col gap-4 border-r p-3',
        rail ? 'w-(--sidebar-w-rail)' : 'w-(--sidebar-w)',
      )}
    >
      <div
        className={cn(
          'flex items-center gap-2 px-2 pt-1 select-none',
          rail && 'justify-center px-0',
        )}
      >
        <Logo size={24} />
        {!rail && (
          <span className="font-display text-[15px] font-semibold tracking-tight">Agentis</span>
        )}
      </div>
      <nav aria-label="Principal" className="flex flex-col gap-1">
        {ITEMS.map((item) => (
          <SideLink key={item.key} item={item} active={active === item.key} rail={rail} />
        ))}
      </nav>
      <ProjectNav rail={rail} filter={filter} readOnly={!online} onSelect={selectProject} />
      <div className="shrink-0">
        <UserMenu variant="chip" side="top" align="start" compact={rail} />
      </div>
    </aside>
  )
}

function BottomNav() {
  const location = useLocation()
  const active = navKeyOf(location.pathname)
  return (
    <nav
      aria-label="Principal"
      className="bg-surface-1 border-border grid shrink-0 grid-cols-5 border-t pb-[env(safe-area-inset-bottom)]"
      style={{ minHeight: 'var(--bottom-nav-h)' }}
    >
      {BOTTOM_ITEMS.map((item) => {
        const Icon = item.icon
        const isActive = active === item.key
        return (
          <NavLink
            key={item.key}
            to={item.to}
            end={item.key === 'inicio'}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors duration-(--dur-fast)',
              isActive ? 'text-agent' : 'text-text-2',
            )}
          >
            {isActive && (
              <motion.span
                layoutId="bottom-ind"
                transition={SPRING.soft}
                className="bg-agent absolute inset-x-6 top-0 h-0.5 rounded-full"
              />
            )}
            <Icon size={19} aria-hidden="true" />
            {item.label}
          </NavLink>
        )
      })}
    </nav>
  )
}

function MobileHeader() {
  return (
    <header className="bg-surface-1 border-border flex h-14 shrink-0 items-center gap-2 border-b px-4">
      <Logo size={22} />
      <span className="font-display flex-1 text-[15px] font-semibold tracking-tight">Agentis</span>
      <UserMenu variant="avatar" />
    </header>
  )
}

export function AppLayout() {
  const location = useLocation()
  const outlet = useOutlet()
  const reduced = useEffectsLevel() === 'reduced'
  const navigate = useNavigate()
  const tablet = useMediaQuery(TABLET_QUERY)
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const showFab = !tablet && location.pathname === '/app'

  return (
    <div className="bg-void flex h-full flex-col md:flex-row">
      {tablet && <Sidebar rail={!desktop} />}
      {!tablet && <MobileHeader />}
      <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <div className="surface-backdrop" data-soft aria-hidden="true" />
        <div className="dot-grid" aria-hidden="true" />
        <div className="relative h-full overflow-y-auto">
          <VerifyBanner />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={pageKeyOf(location.pathname)}
              variants={reduced ? variants.reducedFade : variants.pageEnter}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="relative"
            >
              <PresenceLocation>{outlet}</PresenceLocation>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      <AnimatePresence>
        {showFab && (
          <motion.button
            type="button"
            aria-label="Novo workflow"
            variants={reduced ? variants.reducedFade : variants.popIn}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={() => {
              const search = new URLSearchParams(location.search)
              search.set('novo', '1')
              void navigate(`/app?${search.toString()}`)
            }}
            className="bg-agent text-on-accent shadow-float fixed right-4 bottom-[calc(var(--bottom-nav-h)+16px+env(safe-area-inset-bottom))] z-20 grid size-14 place-items-center rounded-full active:scale-95"
          >
            <Plus size={24} aria-hidden="true" />
          </motion.button>
        )}
      </AnimatePresence>
      {!tablet && <BottomNav />}
      <ProjectDialogs
        onCreated={(project) => {
          void navigate(projectFilterPath(project.id))
        }}
      />
    </div>
  )
}
