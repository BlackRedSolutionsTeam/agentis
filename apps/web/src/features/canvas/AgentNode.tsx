import type { NodeProps } from '@xyflow/react'
import { FileText, X } from 'lucide-react'
import { memo, useContext } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { Id } from '@agentis/core'
import { useWorkspaceStore } from '@/features/workspace'
import { AGENT_COLOR_HEX, AGENT_ICON_COMPONENT } from '@/shared/ui/agentVisuals'
import { cn } from '@/shared/ui/cn'
import { RoleBadge } from '@/shared/ui/RoleBadge'
import { AGENT_ROLE_LABEL } from '@agentis/core'
import { useCanvasUi } from './canvasUiStore'
import type { AgentFlowNode } from './graph'
import { RolesContext } from './nodeContexts'
import { AGENT_HANDLES } from './handles'
import { NodeShell, type SkillState } from './NodeShell'
import { toggleLink } from './canvasActions'

const MAX_CHIPS = 2

interface LinkedSkill {
  linkId: Id
  skillId: Id
}

function skillStateOf(
  linked: readonly LinkedSkill[],
  id: Id,
  dragging: Id | null,
  dropTarget: Id | null,
  hovered: Id | null,
): SkillState | undefined {
  if (dragging !== null) {
    const has = linked.some((item) => item.skillId === dragging)
    if (dropTarget === id) return has ? 'has' : 'over'
    return has ? 'dim' : 'candidate'
  }
  if (hovered === null) return undefined
  return linked.some((item) => item.skillId === hovered) ? 'uses' : 'dim'
}

export const AgentNode = memo(function AgentNode({
  id,
  selected,
  dragging,
}: NodeProps<AgentFlowNode>) {
  const agent = useWorkspaceStore((state) => state.workspace?.agents.find((item) => item.id === id))
  const linkKeys = useWorkspaceStore(
    useShallow((state) =>
      (state.workspace?.links ?? [])
        .filter((link) => link.agentId === id)
        .map((link) => `${link.id}|${link.skillId}`),
    ),
  )
  const skills = useWorkspaceStore((state) => state.workspace?.skills)
  const freshLinks = useCanvasUi((state) => state.freshLinkIds)
  const hoveredSkill = useCanvasUi((state) => state.hoveredSkillId)
  const draggingSkill = useCanvasUi((state) => state.draggingSkillId)
  const dropTarget = useCanvasUi((state) => state.skillDropTargetId)
  const analysis = useContext(RolesContext)
  const fx = useCanvasUi((state) => state.fxLevel)
  if (agent === undefined) return null
  const linked = linkKeys.map((key): LinkedSkill => {
    const [linkId = '', skillId = ''] = key.split('|')
    return { linkId, skillId }
  })
  const names = new Map((skills ?? []).map((skill) => [skill.id, skill.name]))
  const skillCount = linked.length
  const shown = linked.slice(0, MAX_CHIPS)
  const hidden = linked.slice(MAX_CHIPS)
  const skillState = skillStateOf(linked, id, draggingSkill, dropTarget, hoveredSkill)
  const role = analysis.roles.get(id) ?? 'agent'
  const subCount = analysis.delegates.get(id)?.length ?? 0
  const connected = skillCount > 0 || role !== 'agent'
  const Icon = AGENT_ICON_COMPONENT[agent.icon]
  const color = AGENT_COLOR_HEX[agent.color]

  return (
    <NodeShell
      id={id}
      kind="agent"
      accent={color}
      selected={selected}
      dragging={dragging}
      handles={AGENT_HANDLES}
      lonely={!connected}
      role={role}
      skillState={skillState}
    >
      <div className="agent-body">
        <div className="agent-role">
          <RoleBadge
            role={role}
            accent={color}
            animated={fx === 'high' || fx === 'medium'}
            phase={(id.charCodeAt(0) % 8) * 0.15}
          />
        </div>
        <div className="agent-head">
          <span className="agent-avatar" aria-hidden="true">
            <Icon size={22} strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <p className="node-title" title={agent.name}>
              {agent.name}
            </p>
            <p className="node-chip">{agent.model.length > 0 ? agent.model : 'inherit'}</p>
          </div>
        </div>
        <p className="agent-description">
          {agent.description.length > 0 ? agent.description : 'Sem descrição ainda.'}
        </p>
        <div className="agent-foot">
          {skillCount === 0 ? (
            <span className="agent-skills-empty">Arraste uma skill para cá</span>
          ) : (
            <ul className="agent-skills" aria-label="Skills do agente">
              {shown.map(({ linkId, skillId }) => {
                const name = names.get(skillId) ?? ''
                return (
                  <li
                    key={linkId}
                    className={cn(
                      'skill-chip',
                      hoveredSkill === skillId && 'is-lit',
                      freshLinks.has(linkId) && 'is-fresh',
                    )}
                  >
                    <button
                      type="button"
                      className="skill-chip-name nodrag nopan"
                      title={name}
                      onClick={(event) => {
                        event.stopPropagation()
                        useWorkspaceStore.getState().select({ nodeIds: [skillId], linkIds: [] })
                      }}
                    >
                      <FileText size={11} aria-hidden="true" />
                      <span>{name}</span>
                    </button>
                    <button
                      type="button"
                      className="skill-chip-remove nodrag nopan"
                      aria-label={`Tirar ${name} de ${agent.name}`}
                      onClick={(event) => {
                        event.stopPropagation()
                        toggleLink(id, skillId)
                      }}
                    >
                      <X size={11} aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
              {hidden.length > 0 && (
                <li
                  className={cn(
                    'skill-chip is-more tabular',
                    hidden.some((item) => item.skillId === hoveredSkill) && 'is-lit',
                    hidden.some((item) => freshLinks.has(item.linkId)) && 'is-fresh',
                  )}
                  title={hidden.map((item) => names.get(item.skillId) ?? '').join(', ')}
                >
                  +{hidden.length}
                </li>
              )}
            </ul>
          )}
          {subCount > 0 && (
            <span className="agent-subs tabular">
              {subCount} {subCount === 1 ? 'sub' : 'subs'}
            </span>
          )}
        </div>
        <div className="agent-far" aria-hidden="true">
          <span className="agent-far-avatar">
            <Icon size={34} strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <p className="agent-far-title">{agent.name}</p>
            <p className="agent-far-meta tabular">
              {AGENT_ROLE_LABEL[role]} · {skillCount} {skillCount === 1 ? 'skill' : 'skills'}
            </p>
          </div>
        </div>
      </div>
    </NodeShell>
  )
})
