interface CometProps {
  path: string
  dur: number
  begin: number
  color: string
}

export function Comet({ path, dur, begin, color }: CometProps) {
  const t = `${dur}s`
  const b = `${begin}s`
  return (
    <g className="energy-comet" opacity="0">
      <ellipse rx="10" ry="1.6" cx="-7" fill={color} opacity=".45" />
      <circle r="6" fill={color} opacity=".28" />
      <circle r="2.6" fill="#fff" />
      <animateMotion dur={t} begin={b} repeatCount="indefinite" rotate="auto" path={path} />
      <animate
        attributeName="opacity"
        values="0;1;1;0"
        keyTimes="0;.04;.9;1"
        dur={t}
        begin={b}
        repeatCount="indefinite"
      />
    </g>
  )
}

export function BirthComet({ path, color }: Pick<CometProps, 'path' | 'color'>) {
  return (
    <g className="energy-birth">
      <circle r="9" fill={color} opacity=".3" />
      <circle r="4" fill="#fff" />
      <animateMotion dur=".6s" begin="0s" repeatCount="1" fill="freeze" path={path} />
      <animate
        attributeName="opacity"
        values="0;1;1;0"
        keyTimes="0;.1;.85;1"
        dur=".6s"
        repeatCount="1"
        fill="freeze"
      />
    </g>
  )
}

export function ChevronComet({ path, dur, begin, color }: CometProps) {
  const t = `${dur}s`
  const b = `${begin}s`
  return (
    <g className="energy-comet" opacity="0">
      <path d="M-5 -4 L4 0 L-5 4 L-2.5 0 Z" fill={color} />
      <path d="M-5 -4 L4 0 L-5 4 L-2.5 0 Z" fill="#fff" opacity=".55" transform="scale(.5)" />
      <animateMotion dur={t} begin={b} repeatCount="indefinite" rotate="auto" path={path} />
      <animate
        attributeName="opacity"
        values="0;1;1;0"
        keyTimes="0;.04;.9;1"
        dur={t}
        begin={b}
        repeatCount="indefinite"
      />
    </g>
  )
}
