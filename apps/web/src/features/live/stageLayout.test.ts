import { NODE_SIZE } from '@agentis/core/layout'
import { describe, expect, it } from 'vitest'
import type { LiveAgent } from '@/shared/api/contract'
import { displayName } from './liveLabels'
import {
  CAMERA_LIMITS,
  CANVAS_SCALE,
  INSTANCE_GAP_Y,
  cameraFor,
  curveBetween,
  stageGroups,
  stageLayout,
  worldLayout,
} from './stageLayout'

describe('curveBetween', () => {
  it('sai e chega na horizontal quando o alvo está mais ao lado', () => {
    const curve = curveBetween({ x: 0, y: 0 }, { x: 200, y: 100 })
    expect(curve.d).toBe('M 0 0 C 110 0, 90 100, 200 100')
    expect(curve.points[0]).toEqual({ x: 0, y: 0 })
    expect(curve.points.at(-1)).toEqual({ x: 200, y: 100 })
  })

  it('sai e chega na vertical quando o alvo está mais acima ou abaixo', () => {
    const curve = curveBetween({ x: 0, y: 0 }, { x: 50, y: -200 })
    expect(curve.d).toBe('M 0 0 C 0 -110, 50 -90, 50 -200')
  })
})

describe('worldLayout e cameraFor', () => {
  function placed(key: string, x: number, y: number): LiveAgent {
    return {
      key,
      name: key,
      color: 'cyan',
      icon: 'bot',
      role: 'agent',
      status: 'idle',
      task: '',
      progress: null,
      startedAt: null,
      updatedAt: null,
      finishedAt: null,
      step: null,
      metrics: null,
      instanceOf: null,
      position: { x, y },
    }
  }

  it('usa as posições do canvas quando todos os agentes têm posição', () => {
    const layout = worldLayout(
      [placed('lider', 0, 0), placed('dev', 600, -200), placed('qa', 600, 200)],
      [
        { from: 'lider', to: 'dev' },
        { from: 'lider', to: 'qa' },
      ],
    )
    expect(layout.fromCanvas).toBe(true)
    expect(layout.core).toBeNull()
    const lider = layout.nodes.get('lider')
    const dev = layout.nodes.get('dev')
    expect((dev?.x ?? 0) - (lider?.x ?? 0)).toBe(Math.round(600 * CANVAS_SCALE))
    expect(dev?.y).toBeLessThan(lider?.y ?? 0)
  })

  it('cai no layout em colunas quando falta posição', () => {
    const layout = worldLayout(
      [placed('a', 0, 0), { ...placed('b', 0, 0), position: null }],
      [{ from: 'a', to: 'b' }],
    )
    expect(layout.fromCanvas).toBe(false)
  })

  it('a câmera aproxima num agente só e abre para caber vários', () => {
    const bounds = { minX: 0, minY: 0, maxX: 2000, maxY: 1000 }
    const viewport = { width: 800, height: 500 }
    const single = cameraFor([{ x: 1000, y: 500 }], bounds, viewport)
    expect(single.scale).toBe(CAMERA_LIMITS.maxScale)
    expect(single.x + 1000 * single.scale).toBeCloseTo(400, 0)
    expect(single.y + 500 * single.scale).toBeCloseTo(250, 0)
    const three = cameraFor(
      [
        { x: 0, y: 0 },
        { x: 900, y: 300 },
        { x: 400, y: 600 },
      ],
      bounds,
      viewport,
    )
    expect(three.scale).toBeLessThan(single.scale)
    for (const point of [
      { x: 0, y: 0 },
      { x: 900, y: 300 },
      { x: 400, y: 600 },
    ]) {
      const screenX = three.x + point.x * three.scale
      const screenY = three.y + point.y * three.scale
      expect(screenX).toBeGreaterThanOrEqual(0)
      expect(screenX).toBeLessThanOrEqual(viewport.width)
      expect(screenY).toBeGreaterThanOrEqual(0)
      expect(screenY).toBeLessThanOrEqual(viewport.height)
    }
    const all = cameraFor([], bounds, viewport)
    expect(all.scale).toBeLessThan(three.scale)
  })

  it('a instância fica logo abaixo do base no canvas e empurra quem está embaixo na coluna', () => {
    const instance: LiveAgent = {
      ...placed('juiz#2', 0, 0),
      name: 'Juiz #2',
      position: null,
      instanceOf: 'juiz',
    }
    const layout = worldLayout(
      [placed('lider', 0, 200), placed('juiz', 600, 0), instance, placed('relator', 600, 300)],
      [
        { from: 'lider', to: 'juiz' },
        { from: 'lider', to: 'juiz#2' },
        { from: 'lider', to: 'relator' },
      ],
    )
    expect(layout.fromCanvas).toBe(true)
    const juiz = layout.nodes.get('juiz')
    const second = layout.nodes.get('juiz#2')
    const relator = layout.nodes.get('relator')
    expect(second).toEqual({ x: juiz?.x, y: (juiz?.y ?? 0) + INSTANCE_GAP_Y })
    expect(relator?.y).toBe(centerY(300) + INSTANCE_GAP_Y)
    expect(layout.nodes.get('lider')?.y).toBe(centerY(200))
    expect(layout.links).toContainEqual({ from: 'lider', to: 'juiz#2', fromCore: false })
  })
})

function centerY(y: number): number {
  return Math.round((y + NODE_SIZE.agent.height / 2) * CANVAS_SCALE)
}

describe('instâncias no palco em colunas', () => {
  function agentOf(key: string, instanceOf: string | null = null): LiveAgent {
    return {
      key,
      name: key,
      color: 'cyan',
      icon: 'bot',
      role: 'agent',
      status: 'idle',
      task: '',
      progress: null,
      startedAt: null,
      updatedAt: null,
      finishedAt: null,
      step: null,
      metrics: null,
      instanceOf,
      position: null,
    }
  }

  it('separa agentes base e instâncias, ignorando instância de base ausente', () => {
    const groups = stageGroups([
      agentOf('juiz'),
      agentOf('juiz#2', 'juiz'),
      agentOf('juiz#3', 'juiz'),
      agentOf('orfa#2', 'orfa'),
    ])
    expect(groups.bases.map((agent) => agent.key)).toEqual(['juiz', 'orfa#2'])
    expect(groups.instances.get('juiz')).toEqual(['juiz#2', 'juiz#3'])
    expect(groups.baseOf.get('juiz#3')).toBe('juiz')
  })

  it('põe a instância na mesma coluna, logo depois do base', () => {
    const layout = stageLayout(
      [agentOf('lider'), agentOf('juiz'), agentOf('relator'), agentOf('juiz#2', 'juiz')],
      [
        { from: 'lider', to: 'juiz' },
        { from: 'lider', to: 'relator' },
        { from: 'lider', to: 'juiz#2' },
      ],
    )
    const juiz = layout.nodes.get('juiz')
    const second = layout.nodes.get('juiz#2')
    const relator = layout.nodes.get('relator')
    expect(Math.abs((second?.x ?? 0) - (juiz?.x ?? 0))).toBeLessThanOrEqual(84)
    expect(second?.y).toBeGreaterThan(juiz?.y ?? 0)
    expect(relator?.y).toBeGreaterThan(second?.y ?? 0)
    expect(layout.core).toBeNull()
  })

  it('instância de um agente raiz também recebe a ligação do núcleo', () => {
    const layout = stageLayout([agentOf('a'), agentOf('b'), agentOf('a#2', 'a')], [])
    expect(layout.core).not.toBeNull()
    expect(layout.links.filter((link) => link.fromCore).map((link) => link.to)).toEqual([
      'a',
      'a#2',
      'b',
    ])
  })
})

describe('displayName', () => {
  it('tira o sufixo #n do nome da instância, que vira selo', () => {
    expect(displayName({ name: 'Juiz #2', instanceOf: 'juiz' })).toBe('Juiz')
    expect(displayName({ name: 'Item #2', instanceOf: null })).toBe('Item #2')
  })
})
