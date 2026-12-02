import { instanceNumber } from '@agentis/core'
import { AnimatePresence, motion } from 'motion/react'
import { Check, Hourglass, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { LiveAgent, LiveRun } from '@/shared/api/contract'
import { SPRING } from '@/shared/motion'
import { AGENT_COLOR_HEX, AGENT_ICON_COMPONENT } from '@/shared/ui/agentVisuals'
import { cn } from '@/shared/ui/cn'
import { ProgressRing } from './LiveBits'
import { displayName } from './liveLabels'
import {
  STAGE_H,
  STAGE_W,
  cameraFor,
  curveBetween,
  worldLayout,
  type StagePoint,
} from './stageLayout'

const CAMERA_SPRING = { type: 'spring', stiffness: 60, damping: 20, mass: 1.2 } as const

interface LiveStageProps {
  run: LiveRun
  reduced: boolean
}

function isBusy(agent: LiveAgent | undefined): boolean {
  return agent?.status === 'working' || agent?.status === 'waiting'
}

function Comet({
  from,
  to,
  color,
  delay,
}: {
  from: StagePoint
  to: StagePoint
  color: string
  delay: number
}) {
  const track = useMemo(() => curveBetween(from, to).points, [from, to])
  const last = track.length - 1
  return (
    <motion.span
      aria-hidden="true"
      className="pointer-events-none absolute z-10 -ml-1 -mt-1 size-2 rounded-full"
      style={{ background: color, boxShadow: `0 0 12px 3px ${color}` }}
      initial={{ left: track[0]?.x, top: track[0]?.y, opacity: 0, scale: 0.6 }}
      animate={{
        left: track.map((point) => point.x),
        top: track.map((point) => point.y),
        opacity: track.map((_, index) => (index === 0 || index === last ? 0 : 1)),
        scale: track.map((_, index) => (index === 0 || index === last ? 0.6 : 1)),
      }}
      transition={{
        duration: 1.8,
        ease: 'linear',
        repeat: Infinity,
        delay,
      }}
    />
  )
}

interface NodeProps {
  agent: LiveAgent
  point: StagePoint
  big: boolean
  reduced: boolean
  origin: StagePoint | undefined
}

function StageNode({ agent, point, big, reduced, origin }: NodeProps) {
  const [hovered, setHovered] = useState(false)
  const color = AGENT_COLOR_HEX[agent.color]
  const Icon = AGENT_ICON_COMPONENT[agent.icon]
  const size = big ? 76 : 60
  const busy = isBusy(agent)
  const position = { left: point.x, top: point.y }
  const instance = instanceNumber(agent)
  const entry =
    origin === undefined
      ? { opacity: 0, scale: 0.4 }
      : { opacity: 0, scale: 0.4, left: origin.x, top: origin.y }

  return (
    <motion.div
      className={cn(
        'absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center',
        hovered ? 'z-40' : 'z-20',
      )}
      style={{ ...position, ['--live-color' as string]: color }}
      onPointerEnter={() => {
        setHovered(true)
      }}
      onPointerLeave={() => {
        setHovered(false)
      }}
      initial={reduced ? { opacity: 0 } : entry}
      animate={{ opacity: 1, scale: 1, left: position.left, top: position.top }}
      transition={SPRING.node}
    >
      <AnimatePresence>
        {hovered && agent.task.length > 0 && (
          <motion.div
            key="bubble"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, transition: { duration: 0.12 } }}
            transition={SPRING.snappy}
            role="tooltip"
            id={`live-tip-${agent.key}`}
            className="bg-surface-2/95 text-text pointer-events-none absolute bottom-[calc(100%+10px)] w-max max-w-[240px] rounded-xl border px-3 py-2 text-[11.5px] leading-snug shadow-[0_12px_32px_-12px_rgb(0_0_0/0.8)] backdrop-blur"
            style={{ borderColor: `${color}66`, boxShadow: `0 0 24px -10px ${color}` }}
          >
            {agent.task}
            <span
              className="bg-surface-2 absolute -bottom-[5px] left-1/2 size-2.5 -translate-x-1/2 rotate-45 border-r border-b"
              style={{ borderColor: `${color}66` }}
              aria-hidden="true"
            />
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className={cn(
          'relative grid place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-(--color-focus)',
          agent.status === 'failed' && 'live-shake',
        )}
        style={{ width: size, height: size }}
        tabIndex={agent.task.length > 0 ? 0 : -1}
        aria-label={agent.task.length > 0 ? `${agent.name}: ${agent.task}` : agent.name}
        aria-describedby={hovered && agent.task.length > 0 ? `live-tip-${agent.key}` : undefined}
        onFocus={() => {
          setHovered(true)
        }}
        onBlur={() => {
          setHovered(false)
        }}
      >
        {agent.status === 'working' && (
          <>
            <span className="live-ripple" />
            <span className="live-ripple" data-delay />
            <span className="live-orbit" />
          </>
        )}
        {agent.status === 'waiting' && <span className="live-orbit" data-slow />}
        <motion.div
          className="relative grid size-full place-items-center rounded-full border-2"
          animate={{
            opacity: agent.status === 'idle' ? 0.45 : 1,
            boxShadow: busy
              ? `0 0 34px -2px ${color}, inset 0 0 18px ${color}55`
              : agent.status === 'done'
                ? `0 0 20px -6px ${color}`
                : '0 0 0 0 transparent',
          }}
          transition={{ duration: 0.4 }}
          style={{
            borderColor: agent.status === 'failed' ? '#fb7185' : `${color}cc`,
            background: `radial-gradient(circle at 35% 30%, ${color}55, ${color}18 55%, #0a0e18 100%)`,
          }}
        >
          <Icon size={big ? 30 : 24} style={{ color }} aria-hidden="true" />
          {agent.progress !== null && agent.status !== 'idle' && (
            <ProgressRing
              value={agent.progress}
              size={size + 14}
              stroke={3}
              color={agent.status === 'failed' ? '#fb7185' : color}
              track="transparent"
              className="absolute -inset-[7px]"
            />
          )}
        </motion.div>
        {instance !== null && (
          <motion.span
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={SPRING.snappy}
            className="border-void bg-surface-2 tabular absolute -top-1 -left-1 grid h-5 min-w-5 place-items-center rounded-full border-2 px-1 font-mono text-[10px] font-semibold"
            style={{ color }}
            aria-hidden="true"
          >
            #{instance}
          </motion.span>
        )}
        <AnimatePresence>
          {(agent.status === 'done' || agent.status === 'failed' || agent.status === 'waiting') && (
            <motion.span
              key={agent.status}
              initial={reduced ? { opacity: 0 } : { scale: 0, rotate: -40 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={SPRING.snappy}
              className={cn(
                'border-void absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full border-2',
                agent.status === 'done' && 'bg-ok text-on-accent',
                agent.status === 'failed' && 'bg-err text-on-accent',
                agent.status === 'waiting' && 'bg-warn text-on-accent',
              )}
            >
              {agent.status === 'done' && <Check size={13} strokeWidth={3} aria-hidden="true" />}
              {agent.status === 'failed' && <X size={13} strokeWidth={3} aria-hidden="true" />}
              {agent.status === 'waiting' && (
                <Hourglass size={12} strokeWidth={2.6} aria-hidden="true" />
              )}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <div className="pointer-events-none absolute top-full left-1/2 mt-2.5 flex w-max -translate-x-1/2 flex-col items-center">
        <span
          className={cn(
            'font-display max-w-[140px] truncate text-center text-[12.5px] font-semibold',
            agent.status === 'idle' ? 'text-text-3' : 'text-text',
          )}
        >
          {displayName(agent)}
        </span>
        {agent.progress !== null && agent.status !== 'idle' && (
          <span className="tabular font-mono text-[10.5px]" style={{ color }}>
            {agent.progress}%
          </span>
        )}
      </div>
    </motion.div>
  )
}

function CoreNode({ point, label, active }: { point: StagePoint; label: string; active: boolean }) {
  return (
    <motion.div
      className="absolute z-20 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
      style={{ left: point.x, top: point.y }}
      initial={{ opacity: 0, scale: 0.5 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={SPRING.node}
    >
      <div className="relative grid size-[84px] place-items-center">
        {active && (
          <>
            <span className="live-ripple" style={{ ['--live-color' as string]: '#a78bfa' }} />
            <span
              className="live-ripple"
              data-delay
              style={{ ['--live-color' as string]: '#22d3ee' }}
            />
          </>
        )}
        <div className="live-node-core absolute inset-0 rounded-full p-[2px] shadow-[0_0_50px_-6px_rgb(167_139_250/0.7)]">
          <div className="bg-canvas grid size-full place-items-center rounded-full">
            <Sparkles size={30} className="text-skill" aria-hidden="true" />
          </div>
        </div>
      </div>
      <span className="font-display live-text-gradient pointer-events-none absolute top-full left-1/2 mt-2.5 w-max -translate-x-1/2 text-[12.5px] font-bold">
        {label}
      </span>
    </motion.div>
  )
}

export function LiveStage({ run, reduced }: LiveStageProps) {
  const layout = useMemo(() => worldLayout(run.agents, run.edges), [run.agents, run.edges])
  const byKey = useMemo(() => new Map(run.agents.map((agent) => [agent.key, agent])), [run.agents])
  const running = run.status === 'running'
  const centerKey = layout.core === null ? [...layout.nodes.keys()][0] : undefined
  const stageRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState({ width: STAGE_W, height: STAGE_H })

  useEffect(() => {
    const element = stageRef.current
    if (element === null) return undefined
    const observer = new ResizeObserver(([entry]) => {
      if (entry === undefined) return
      setViewport({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [])

  const focusKeys = run.agents.filter((agent) => running && isBusy(agent)).map((agent) => agent.key)
  const focusSignature = focusKeys.join('|')
  const camera = useMemo(() => {
    const keys = focusSignature === '' ? [] : focusSignature.split('|')
    const focus = keys
      .map((key) => layout.nodes.get(key))
      .filter((point): point is StagePoint => point !== undefined)
    return cameraFor(focus, layout.bounds, viewport)
  }, [focusSignature, layout, viewport])

  function pointOf(key: string): StagePoint | undefined {
    return key === 'core' ? (layout.core ?? undefined) : layout.nodes.get(key)
  }

  return (
    <div
      ref={stageRef}
      className="live-stage border-border relative w-full overflow-hidden rounded-2xl border"
      style={{ aspectRatio: `${STAGE_W} / ${STAGE_H}`, minHeight: 300 }}
      role="img"
      aria-label={`Mapa do time: ${run.agents.map((agent) => agent.name).join(', ') || 'nenhum agente ainda'}`}
    >
      <div className="live-aurora" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="live-grid" aria-hidden="true" />

      <motion.div
        className="absolute top-0 left-0 origin-top-left"
        initial={false}
        animate={{ x: camera.x, y: camera.y, scale: camera.scale }}
        transition={reduced ? { duration: 0 } : CAMERA_SPRING}
      >
        <svg
          className="absolute top-0 left-0 overflow-visible"
          width={1}
          height={1}
          aria-hidden="true"
        >
          <defs>
            {layout.links.map((link) => {
              const target = byKey.get(link.to)
              const from = link.fromCore
                ? '#a78bfa'
                : AGENT_COLOR_HEX[byKey.get(link.from)?.color ?? 'cyan']
              const to = AGENT_COLOR_HEX[target?.color ?? 'cyan']
              return (
                <linearGradient
                  key={`${link.from}-${link.to}`}
                  id={`live-g-${run.id}-${link.from}-${link.to}`}
                  gradientUnits="userSpaceOnUse"
                  x1={pointOf(link.from)?.x}
                  y1={pointOf(link.from)?.y}
                  x2={pointOf(link.to)?.x}
                  y2={pointOf(link.to)?.y}
                >
                  <stop offset="0%" stopColor={from} />
                  <stop offset="100%" stopColor={to} />
                </linearGradient>
              )
            })}
          </defs>
          {layout.links.map((link) => {
            const from = pointOf(link.from)
            const to = pointOf(link.to)
            if (from === undefined || to === undefined) return null
            const active = running && isBusy(byKey.get(link.to))
            const done = byKey.get(link.to)?.status === 'done'
            const { d } = curveBetween(from, to)
            const stroke = `url(#live-g-${run.id}-${link.from}-${link.to})`
            return (
              <g key={`${link.from}-${link.to}`} fill="none" strokeLinecap="round">
                <path
                  d={d}
                  stroke="rgb(163 176 201 / 0.14)"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
                <motion.path
                  d={d}
                  stroke={stroke}
                  strokeWidth={7}
                  vectorEffect="non-scaling-stroke"
                  initial={false}
                  animate={{ opacity: active ? 0.22 : done ? 0.08 : 0 }}
                  transition={{ duration: 0.4 }}
                />
                <motion.path
                  d={d}
                  stroke={stroke}
                  strokeWidth={2.5}
                  vectorEffect="non-scaling-stroke"
                  className={active ? 'live-dash' : undefined}
                  initial={false}
                  animate={{ opacity: active ? 0.95 : done ? 0.4 : 0 }}
                  transition={{ duration: 0.4 }}
                />
              </g>
            )
          })}
        </svg>

        {!reduced &&
          layout.links.map((link, index) => {
            const from = pointOf(link.from)
            const to = pointOf(link.to)
            const target = byKey.get(link.to)
            if (from === undefined || to === undefined || !running || target?.status !== 'working')
              return null
            return (
              <Comet
                key={`c-${link.from}-${link.to}`}
                from={from}
                to={to}
                color={AGENT_COLOR_HEX[target.color]}
                delay={(index % 4) * 0.4}
              />
            )
          })}

        {layout.core !== null && (
          <CoreNode point={layout.core} label={run.clientName || 'IA'} active={running} />
        )}

        {run.agents.map((agent) => {
          const point = layout.nodes.get(agent.key)
          if (point === undefined) return null
          return (
            <StageNode
              key={agent.key}
              agent={agent}
              point={point}
              big={agent.key === centerKey}
              reduced={reduced}
              origin={agent.instanceOf === null ? undefined : layout.nodes.get(agent.instanceOf)}
            />
          )
        })}
      </motion.div>

      {run.agents.length === 0 && (
        <div className="text-text-3 absolute inset-x-0 bottom-6 text-center text-[12px]">
          Os agentes aparecem aqui assim que a IA relatar o primeiro passo.
        </div>
      )}
    </div>
  )
}
