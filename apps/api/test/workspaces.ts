import {
  addAgent,
  addSkill,
  connect,
  createWorkspace,
  delegate,
  type Workspace,
} from '@agentis/core'

export function emptyWorkspace(name = 'Teste'): Workspace {
  const created = createWorkspace(name)
  if (!created.ok) throw new Error(created.error.message)
  return created.value
}

export function teamWorkspace(name = 'Time'): Workspace {
  let ws = emptyWorkspace(name)
  const lead = addAgent(ws, { name: 'Líder', position: { x: 0, y: 0 } })
  if (!lead.ok) throw new Error(lead.error.message)
  ws = lead.value.workspace
  const worker = addAgent(ws, { name: 'Operário', position: { x: 300, y: 100 } })
  if (!worker.ok) throw new Error(worker.error.message)
  ws = worker.value.workspace
  const skill = addSkill(ws, { name: 'Testar', position: { x: 600, y: 100 } })
  if (!skill.ok) throw new Error(skill.error.message)
  ws = skill.value.workspace
  const link = connect(ws, worker.value.item.id, skill.value.item.id)
  if (!link.ok) throw new Error(link.error.message)
  ws = link.value.workspace
  const delegation = delegate(ws, lead.value.item.id, worker.value.item.id)
  if (!delegation.ok) throw new Error(delegation.error.message)
  return delegation.value.workspace
}
