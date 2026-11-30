import { useId } from 'react'

export function Logo({ size = 22 }: { size?: number }) {
  const gradient = useId()
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="4" y1="6" x2="20" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: 'var(--color-agent)' }} />
          <stop offset="1" style={{ stopColor: 'var(--color-skill)' }} />
        </linearGradient>
      </defs>
      <path
        d="M6.5 7 C 13 7, 11 17, 17.5 17"
        stroke={`url(#${gradient})`}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="5.5" cy="7" r="3" fill="var(--color-agent)" />
      <circle cx="18.5" cy="17" r="3" fill="var(--color-skill)" />
    </svg>
  )
}
