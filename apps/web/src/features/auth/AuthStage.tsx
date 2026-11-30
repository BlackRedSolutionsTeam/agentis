import { motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { AGENT_COLOR_HEX } from '@/shared/ui/agentVisuals'
import { DURATION, EASE, ENERGY, STAGGER, useEffectsLevel } from '@/shared/motion'

interface StageNode {
  id: string
  x: number
  y: number
  w: number
  h: number
  label: string
  kind: 'orchestrator' | 'agent' | 'skill'
  color: string
}

const NODES: readonly StageNode[] = [
  {
    id: 'o',
    x: 40,
    y: 190,
    w: 150,
    h: 54,
    label: 'Orquestrador',
    kind: 'orchestrator',
    color: AGENT_COLOR_HEX.cyan,
  },
  {
    id: 'a',
    x: 280,
    y: 90,
    w: 140,
    h: 48,
    label: 'Revisor',
    kind: 'agent',
    color: AGENT_COLOR_HEX.purple,
  },
  {
    id: 'b',
    x: 280,
    y: 290,
    w: 140,
    h: 48,
    label: 'Testador',
    kind: 'agent',
    color: AGENT_COLOR_HEX.green,
  },
  { id: 's1', x: 520, y: 40, w: 116, h: 34, label: 'lint', kind: 'skill', color: '#a78bfa' },
  { id: 's2', x: 520, y: 140, w: 116, h: 34, label: 'segurança', kind: 'skill', color: '#a78bfa' },
  { id: 's3', x: 520, y: 300, w: 116, h: 34, label: 'cobertura', kind: 'skill', color: '#a78bfa' },
]

const EDGES: readonly { from: string; to: string; delegate: boolean }[] = [
  { from: 'o', to: 'a', delegate: true },
  { from: 'o', to: 'b', delegate: true },
  { from: 'a', to: 's1', delegate: false },
  { from: 'a', to: 's2', delegate: false },
  { from: 'b', to: 's3', delegate: false },
]

function byId(id: string): StageNode {
  const node = NODES.find((item) => item.id === id)
  if (node === undefined) throw new Error(`Nó de demonstração inexistente: ${id}`)
  return node
}

function pathBetween(from: StageNode, to: StageNode): string {
  const x1 = from.x + from.w
  const y1 = from.y + from.h / 2
  const x2 = to.x
  const y2 = to.y + to.h / 2
  const dx = Math.max(40, (x2 - x1) * 0.45)
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`
}

export function AuthStage() {
  const reduced = useEffectsLevel() === 'reduced'
  const svgRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (svg === null) return undefined
    function sync(): void {
      if (document.visibilityState === 'hidden') svg?.pauseAnimations()
      else svg?.unpauseAnimations()
    }
    document.addEventListener('visibilitychange', sync)
    return () => {
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])

  const cometSeconds = (length: number): number =>
    Math.max(1.5, Math.min(5, length / ENERGY.speedPxPerS))

  return (
    <div
      aria-hidden="true"
      className="relative hidden h-full flex-col items-center justify-center gap-10 px-10 lg:flex"
    >
      <svg ref={svgRef} viewBox="0 0 680 380" className="w-full max-w-[680px]">
        <defs>
          {EDGES.map((edge) => {
            const from = byId(edge.from)
            const to = byId(edge.to)
            return (
              <linearGradient
                key={`${edge.from}-${edge.to}`}
                id={`stage-${edge.from}-${edge.to}`}
                gradientUnits="userSpaceOnUse"
                x1={from.x + from.w}
                y1={from.y + from.h / 2}
                x2={to.x}
                y2={to.y + to.h / 2}
              >
                <stop offset="0" stopColor={from.color} />
                <stop offset="1" stopColor={to.color} />
              </linearGradient>
            )
          })}
        </defs>
        {EDGES.map((edge, index) => {
          const d = pathBetween(byId(edge.from), byId(edge.to))
          const stroke = `url(#stage-${edge.from}-${edge.to})`
          const delay = (NODES.length * STAGGER.stepMs) / 1000 + index * 0.08
          return (
            <motion.g
              key={`${edge.from}-${edge.to}`}
              initial={{ opacity: 0 }}
              animate={{
                opacity: 1,
                transition: { delay, duration: DURATION.energyCreate, ease: EASE.standard },
              }}
            >
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={edge.delegate ? 8 : 5}
                opacity={0.12}
              />
              {edge.delegate ? (
                <>
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={4}
                    opacity={0.55}
                    strokeLinecap="round"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="var(--color-canvas)"
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                </>
              ) : (
                <path d={d} fill="none" stroke={stroke} strokeWidth={1.6} strokeLinecap="round" />
              )}
              {!reduced && (
                <path
                  d={d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeDasharray="2 14"
                  className="drop-march-slow"
                />
              )}
              {!reduced &&
                (edge.delegate ? (
                  <path d="M -4 -3.5 L 4 0 L -4 3.5 Z" fill={byId(edge.to).color}>
                    <animateMotion
                      dur={`${cometSeconds(300)}s`}
                      begin={`${index * 0.4}s`}
                      repeatCount="indefinite"
                      rotate="auto"
                      path={d}
                    />
                  </path>
                ) : (
                  <circle r={2.6} fill={byId(edge.to).color}>
                    <animateMotion
                      dur={`${cometSeconds(260)}s`}
                      begin={`${index * 0.5}s`}
                      repeatCount="indefinite"
                      path={d}
                    />
                  </circle>
                ))}
            </motion.g>
          )
        })}
        {NODES.map((node, index) => (
          <motion.g
            key={node.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: {
                delay: (index * STAGGER.stepMs) / 1000,
                duration: DURATION.slow,
                ease: EASE.standard,
              },
            }}
          >
            {node.kind === 'orchestrator' && (
              <rect
                x={node.x - 5}
                y={node.y - 5}
                width={node.w + 10}
                height={node.h + 10}
                rx={22}
                fill="none"
                stroke={node.color}
                strokeOpacity={0.35}
              />
            )}
            <rect
              x={node.x}
              y={node.y}
              width={node.w}
              height={node.h}
              rx={node.kind === 'skill' ? 14 : 18}
              fill="var(--color-surface-2)"
              stroke={node.color}
              strokeOpacity={0.85}
            />
            <text
              x={node.x + node.w / 2}
              y={node.y + node.h / 2 + 4}
              textAnchor="middle"
              fill="var(--color-text)"
              fontSize={node.kind === 'skill' ? 12 : 13}
              fontFamily="var(--font-display)"
              fontWeight={600}
            >
              {node.label}
            </text>
          </motion.g>
        ))}
      </svg>
      <div className="max-w-md text-center">
        <p className="font-display text-[28px] leading-tight font-semibold tracking-tight">
          Monte times de agentes.
        </p>
        <p className="text-text-2 mt-2 text-[15px]">
          Exporte para Claude Code, Codex, Cursor e Gemini CLI.
        </p>
      </div>
    </div>
  )
}
