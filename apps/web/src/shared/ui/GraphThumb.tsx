import { useId } from 'react'
import type { Thumbnail } from '@/shared/api/contract'
import { SKILL_COLOR_HEX } from './agentVisuals'
import { cn } from './cn'
import { layoutThumbnail, type ThumbRole } from './thumbLayout'

interface GraphThumbProps {
  thumbnail: Thumbnail | null
  className?: string
}

const AGENT_COLOR = 'var(--color-agent)'

function strokeFor(role: ThumbRole): string {
  return role === 'skill' ? SKILL_COLOR_HEX : AGENT_COLOR
}

export function GraphThumb({ thumbnail, className }: GraphThumbProps) {
  const gradientId = useId()
  const layout = thumbnail === null ? null : layoutThumbnail(thumbnail)
  if (layout === null) {
    return (
      <div className={cn('text-text-3 grid place-items-center text-[11px]', className)}>
        Sem conteúdo ainda
      </div>
    )
  }
  const { viewBox, rects, paths } = layout
  const unit = viewBox.w / 220
  return (
    <svg
      viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={`Miniatura do grafo: ${rects.length} itens`}
      className={cn('thumb', className)}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={AGENT_COLOR} />
          <stop offset="1" stopColor={SKILL_COLOR_HEX} />
        </linearGradient>
      </defs>
      <g className="thumb-edges" fill="none">
        {paths.map((path, index) => (
          <g key={index}>
            <path
              className="thumb-glow"
              d={path.d}
              stroke={`url(#${gradientId})`}
              strokeWidth={unit * 4}
              strokeOpacity={0}
            />
            {path.kind === 'delegation' ? (
              <>
                <path
                  d={path.d}
                  stroke={`url(#${gradientId})`}
                  strokeWidth={unit * 2.4}
                  strokeOpacity={0.8}
                />
                <path d={path.d} stroke="var(--color-surface-1)" strokeWidth={unit} />
                <path
                  d={`M ${path.x2 - unit * 3} ${path.y2 - unit * 1.6} L ${path.x2} ${path.y2} L ${path.x2 - unit * 3} ${path.y2 + unit * 1.6} Z`}
                  fill={AGENT_COLOR}
                  stroke="none"
                />
              </>
            ) : (
              <path
                d={path.d}
                stroke={`url(#${gradientId})`}
                strokeWidth={unit}
                strokeOpacity={0.9}
              />
            )}
            <path
              className="thumb-energy"
              d={path.d}
              stroke={`url(#${gradientId})`}
              strokeWidth={unit * 1.2}
              strokeDasharray={`${unit * 2} ${unit * 6}`}
              strokeOpacity={0}
            />
          </g>
        ))}
      </g>
      {rects.map((rect, index) => (
        <g key={index}>
          {rect.role === 'orchestrator' && (
            <rect
              x={rect.x - unit * 2}
              y={rect.y - unit * 2}
              width={rect.w + unit * 4}
              height={rect.h + unit * 4}
              rx={rect.h * 0.4}
              fill="none"
              stroke={AGENT_COLOR}
              strokeOpacity={0.35}
              strokeWidth={unit}
            />
          )}
          <rect
            className="thumb-node"
            x={rect.x}
            y={rect.y}
            width={rect.w}
            height={rect.h}
            rx={rect.h * (rect.role === 'skill' ? 0.32 : 0.4)}
            fill="var(--color-surface-3)"
            stroke={strokeFor(rect.role)}
            strokeWidth={unit * 1.1}
            strokeOpacity={0.8}
          />
        </g>
      ))}
    </svg>
  )
}
