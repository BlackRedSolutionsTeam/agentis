import { AGENT_COLORS } from '@agentis/core'
import { AGENT_COLOR_HEX } from './agentVisuals'

export function hashText(text: string): number {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function avatarGradient(seed: string): string {
  const hash = hashText(seed.toLowerCase())
  const first = hash % AGENT_COLORS.length
  const offset = 1 + (Math.floor(hash / AGENT_COLORS.length) % (AGENT_COLORS.length - 1))
  const second = (first + offset) % AGENT_COLORS.length
  const a = AGENT_COLOR_HEX[AGENT_COLORS[first] ?? 'cyan']
  const b = AGENT_COLOR_HEX[AGENT_COLORS[second] ?? 'purple']
  return `linear-gradient(135deg, ${a}, ${b})`
}

export function initialsOf(name: string, email: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word !== '')
  const first = words[0]
  const last = words.length > 1 ? words.at(-1) : undefined
  if (first === undefined) return (email.trim().charAt(0) || '?').toUpperCase()
  const letters = last === undefined ? first.slice(0, 2) : `${first.charAt(0)}${last.charAt(0)}`
  return letters.toUpperCase()
}
