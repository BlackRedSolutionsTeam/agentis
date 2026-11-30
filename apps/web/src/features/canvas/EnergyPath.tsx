import { memo } from 'react'
import { BirthComet, ChevronComet, Comet } from './Comet'
import { cometBegin, dashDelay } from './cometTiming'
import { COMET_COUNT, type FxLevel } from './fxLevel'
import { DURATION } from '@/shared/motion'
import type { EdgeIntensity } from './useEdgeIntensity'

export interface EnergyPathProps {
  id: string
  path: string
  sx: number
  sy: number
  tx: number
  ty: number
  from: string
  to: string
  intensity: EdgeIntensity
  fx: FxLevel
  particles: boolean
  cometBudget: number
  fresh: boolean
  leaving: boolean
  cycle: number
  variant?: 'link' | 'delegation'
  inLoop?: boolean
  onRailEnd?: (animationName: string) => void
}

const DASH_SECONDS = DURATION.energyDash

function cometsFor(fx: FxLevel, intensity: EdgeIntensity): number {
  if (fx === 'medium') return intensity === 'related' || intensity === 'selected' ? 1 : 0
  return COMET_COUNT[fx]
}

export const EnergyPath = memo(function EnergyPath({
  id,
  path,
  sx,
  sy,
  tx,
  ty,
  from,
  to,
  intensity,
  fx,
  particles,
  cometBudget,
  fresh,
  leaving,
  cycle,
  variant = 'link',
  inLoop = false,
  onRailEnd,
}: EnergyPathProps) {
  const gradient = `eg-${id}`
  const active = intensity === 'related' || intensity === 'selected'
  const showDash = fx === 'high' || fx === 'medium' || (fx === 'low' && active)
  const comets = Math.min(cometsFor(fx, intensity), cometBudget)
  const stroke = `url(#${gradient})`
  const delegation = variant === 'delegation'
  const marker = `ea-${id}`
  const CometShape = delegation ? ChevronComet : Comet

  return (
    <g
      className="energy-edge"
      data-intensity={intensity}
      data-fx={fx}
      data-fresh={fresh ? '' : undefined}
      data-leaving={leaving ? '' : undefined}
      data-variant={variant}
      data-cycle={inLoop ? '' : undefined}
    >
      <defs>
        <linearGradient
          id={gradient}
          gradientUnits="userSpaceOnUse"
          x1={sx}
          y1={sy}
          x2={tx}
          y2={ty}
        >
          <stop offset="0" style={{ stopColor: from }} />
          <stop offset="1" style={{ stopColor: to }} />
        </linearGradient>
        {delegation && (
          <marker
            id={marker}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="9"
            markerHeight="9"
            markerUnits="userSpaceOnUse"
            orient="auto"
          >
            <path className="energy-arrow-head" d="M0 0 L10 5 L0 10 z" style={{ fill: to }} />
          </marker>
        )}
      </defs>
      <path d={path} className="energy-glow" stroke={stroke} />
      <path
        d={path}
        className="energy-rail"
        stroke={stroke}
        pathLength={1}
        onAnimationEnd={(event) => {
          onRailEnd?.(event.animationName)
        }}
      />
      {delegation && <path d={path} className="energy-core" pathLength={1} />}
      {showDash && (
        <path
          d={path}
          className="energy-dash"
          stroke={stroke}
          style={fresh ? undefined : { animationDelay: `${dashDelay(id, DASH_SECONDS)}s` }}
        />
      )}
      {Array.from({ length: comets }, (_, index) => (
        <CometShape
          key={index}
          path={path}
          dur={cycle}
          begin={cometBegin(id, index, comets, cycle)}
          color={to}
        />
      ))}
      {fresh && particles && fx !== 'off' && <BirthComet path={path} color={to} />}
      {delegation ? (
        <path d={path} className="energy-arrow" markerEnd={`url(#${marker})`} />
      ) : (
        <circle className="energy-end" cx={tx} cy={ty} r={3} style={{ fill: to }} />
      )}
    </g>
  )
})
