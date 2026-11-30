import { addAgent, addSkill, type Workspace } from '@agentis/core'
import { describe, expect, it } from 'vitest'
import { emptyWorkspace, teamWorkspace } from '../../test/workspaces'
import { buildThumbnail, workspaceCounts } from './summary'

function withAgents(count: number): Workspace {
  let ws = emptyWorkspace()
  for (let index = 0; index < count; index += 1) {
    const added = addAgent(ws, {
      name: `Agente ${index}`,
      position: { x: index * 100, y: index * 40 },
    })
    if (!added.ok) throw new Error(added.error.message)
    ws = added.value.workspace
  }
  return ws
}

describe('workspaceCounts', () => {
  it('conta agentes, skills, ligações e delegações', () => {
    expect(workspaceCounts(teamWorkspace())).toEqual({
      agentCount: 2,
      skillCount: 1,
      linkCount: 1,
      delegationCount: 1,
    })
  })
})

describe('buildThumbnail', () => {
  it('não gera miniatura para workflow vazio', () => {
    expect(buildThumbnail(emptyWorkspace())).toBeNull()
  })

  it('normaliza as posições para 0..1000 mantendo a proporção e centraliza', () => {
    const thumbnail = buildThumbnail(teamWorkspace())
    expect(thumbnail?.nodes).toHaveLength(3)
    for (const node of thumbnail?.nodes ?? []) {
      expect(node.x).toBeGreaterThanOrEqual(0)
      expect(node.x).toBeLessThanOrEqual(1000)
      expect(node.y).toBeGreaterThanOrEqual(0)
      expect(node.y).toBeLessThanOrEqual(1000)
    }
    const xs = thumbnail?.nodes.map((node) => node.x) ?? []
    expect(Math.min(...xs)).toBe(0)
    expect(Math.max(...xs)).toBe(1000)
  })

  it('separa o tipo do nó e da aresta (skill x delegação)', () => {
    const thumbnail = buildThumbnail(teamWorkspace())
    expect(thumbnail?.nodes.map((node) => node.kind)).toEqual(['agent', 'agent', 'skill'])
    expect(thumbnail?.edges.map((edge) => edge.kind).sort()).toEqual(['delegation', 'skill'])
  })

  it('com um só nó, centraliza no meio', () => {
    const thumbnail = buildThumbnail(withAgents(1))
    expect(thumbnail?.nodes).toEqual([{ x: 500, y: 500, kind: 'agent' }])
  })

  it('limita a 80 nós e só mantém arestas entre nós incluídos', () => {
    let ws = withAgents(85)
    const skill = addSkill(ws, { name: 'S', position: { x: 0, y: 0 } })
    if (!skill.ok) throw new Error(skill.error.message)
    ws = skill.value.workspace
    const thumbnail = buildThumbnail(ws)
    expect(thumbnail?.nodes).toHaveLength(80)
    expect(thumbnail?.nodes.every((node) => node.kind === 'agent')).toBe(true)
    expect(thumbnail?.edges).toEqual([])
  })
})
