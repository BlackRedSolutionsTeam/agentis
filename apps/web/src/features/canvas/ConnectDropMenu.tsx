import { getBezierPath, Position, useStore } from '@xyflow/react'
import { AnimatePresence, motion } from 'motion/react'
import { Bot, CornerDownRight, FileText, Network, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { NODE_SIZE } from '@agentis/core/layout'
import { DURATION, EASE, SPRING, useEffectsLevel } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { createConnected, type ConnectedKind } from './canvasActions'
import { placeDropMenu } from './dropMenuPlacement'
import { useCanvasUi, type DropMenuState } from './canvasUiStore'

interface DropOption {
  kind: ConnectedKind
  label: string
  hint: string
  icon: LucideIcon
}

const OPTIONS: Record<DropMenuState['origin'], readonly DropOption[]> = {
  'agent-out': [
    {
      kind: 'subagent',
      label: 'Novo sub-agente',
      hint: 'Cria um agente aqui e delega a ele',
      icon: CornerDownRight,
    },
    {
      kind: 'skill',
      label: 'Nova skill',
      hint: 'Cria uma skill aqui e liga ao agente',
      icon: FileText,
    },
  ],
  'agent-in': [
    {
      kind: 'orchestrator',
      label: 'Novo orquestrador',
      hint: 'Cria um agente que delega a este',
      icon: Network,
    },
  ],
  skill: [
    {
      kind: 'agent',
      label: 'Novo agente',
      hint: 'Cria um agente ligado a esta skill',
      icon: Bot,
    },
  ],
}

const MENU_WIDTH = 248
const ITEM_HEIGHT = 52
const FOOTER_HEIGHT = 28
const EDGE_MARGIN = 8
const GHOST_GAP = 10

function isLeftSide(origin: DropMenuState['origin']): boolean {
  return origin !== 'agent-out'
}

export function ConnectDropMenu() {
  const menu = useCanvasUi((state) => state.dropMenu)
  return (
    <AnimatePresence>
      {menu !== null && <DropMenuBody key="drop-menu" menu={menu} />}
    </AnimatePresence>
  )
}

function DropMenuBody({ menu }: { menu: DropMenuState }) {
  const reduced = useEffectsLevel() === 'reduced'
  const zoom = useStore((state) => state.transform[2])
  const ref = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const options = OPTIONS[menu.origin]
  const close = useCanvasUi.getState().closeDropMenu

  const rootRect = document.querySelector('.canvas-root')?.getBoundingClientRect()
  const rootLeft = rootRect?.left ?? 0
  const rootTop = rootRect?.top ?? 0
  const rootWidth = rootRect?.width ?? window.innerWidth
  const rootHeight = rootRect?.height ?? window.innerHeight
  const height = options.length * ITEM_HEIGHT + FOOTER_HEIGHT + 12
  const px = menu.client.x - rootLeft
  const py = menu.client.y - rootTop
  const activeOption = options[active] ?? options[0]
  const ghostSize = NODE_SIZE[activeOption?.kind === 'skill' ? 'skill' : 'agent']
  const ghostWidth = ghostSize.width * zoom
  const ghostHeight = ghostSize.height * zoom
  const toTheLeft = isLeftSide(menu.origin)
  const { left, top } = placeDropMenu({
    point: { x: px, y: py },
    ghost: { width: ghostWidth, height: ghostHeight },
    ghostOnLeft: toTheLeft,
    menu: { width: MENU_WIDTH, height },
    root: { width: rootWidth, height: rootHeight },
    margin: EDGE_MARGIN,
    gap: GHOST_GAP,
  })

  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
  }, [])

  useEffect(() => {
    function onPointerDown(event: PointerEvent): void {
      if (ref.current?.contains(event.target as Node) !== true) close()
    }
    window.addEventListener('pointerdown', onPointerDown, { capture: true })
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, { capture: true })
    }
  }, [close])

  function choose(option: DropOption): void {
    close()
    createConnected(option.kind, menu.originId, menu.flow)
  }

  function focusItem(index: number): void {
    const next = (index + options.length) % options.length
    setActive(next)
    ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[next]?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusItem(active + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusItem(active - 1)
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  }

  const ghostStyle: CSSProperties = {
    left: px - (toTheLeft ? ghostWidth : 0),
    top: py - ghostHeight / 2,
    width: ghostWidth,
    height: ghostHeight,
  }
  const [path] = getBezierPath({
    sourceX: menu.from.x - rootLeft,
    sourceY: menu.from.y - rootTop,
    sourcePosition: toTheLeft ? Position.Left : Position.Right,
    targetX: px,
    targetY: py,
    targetPosition: toTheLeft ? Position.Right : Position.Left,
    curvature: 0.32,
  })
  const fade = reduced ? 0.08 : DURATION.fast
  const exit = { opacity: 0, transition: { duration: fade, ease: EASE.exit } }

  return (
    <>
      <motion.svg
        aria-hidden="true"
        className="drop-line"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: DURATION.fast } }}
        exit={exit}
      >
        <g className="energy-conn" data-state="idle" style={{ color: menu.color }}>
          <path d={path} className="energy-conn-glow" />
          <path d={path} className="energy-conn-dash" />
        </g>
      </motion.svg>
      <motion.div
        aria-hidden="true"
        className={cn('drop-ghost', activeOption?.kind === 'skill' && 'is-skill')}
        style={ghostStyle}
        initial={{ opacity: 0, scale: reduced ? 1 : 0.9 }}
        animate={{ opacity: 0.5, scale: 1, transition: reduced ? { duration: 0.08 } : SPRING.node }}
        exit={exit}
      />
      <motion.div
        ref={ref}
        role="menu"
        aria-label="Criar e ligar"
        className="drop-menu"
        style={{ left, top, width: MENU_WIDTH, transformOrigin: `${px - left}px ${py - top}px` }}
        initial={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
        animate={{
          opacity: 1,
          scale: 1,
          transition: { duration: reduced ? 0.08 : DURATION.base, ease: EASE.standard },
        }}
        exit={exit}
        onKeyDown={onKeyDown}
      >
        {options.map((option, index) => {
          const Icon = option.icon
          return (
            <button
              key={option.kind}
              type="button"
              role="menuitem"
              tabIndex={index === active ? 0 : -1}
              className="drop-item"
              onPointerEnter={() => {
                setActive(index)
              }}
              onFocus={() => {
                setActive(index)
              }}
              onClick={() => {
                choose(option)
              }}
            >
              <span className="drop-item-icon" aria-hidden="true">
                <Icon size={16} strokeWidth={1.75} />
              </span>
              <span className="min-w-0">
                <span className="drop-item-label">{option.label}</span>
                <span className="drop-item-hint">{option.hint}</span>
              </span>
            </button>
          )
        })}
        <p className="drop-footer">Esc cancela</p>
      </motion.div>
    </>
  )
}
