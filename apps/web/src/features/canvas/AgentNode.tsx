import type { NodeProps } from '@xyflow/react'
import { memo, useContext } from 'react'
import { useWorkspaceStore } from '@/features/workspace'
import { AGENT_COLOR_HEX, AGENT_ICON_COMPONENT } from '@/shared/ui/agentVisuals'
import { RoleBadge } from '@/shared/ui/RoleBadge'
import { AGENT_ROLE_LABEL } from '@agentis/core'
import { useCanvasUi } from './canvasUiStore'
import type { AgentFlowNode } from './graph'
import { RolesContext } from './nodeContexts'
import { AGENT_HANDLES } from './handles'
import { NodeShell } from './NodeShell'

const MAX_DOTS = 4

export const AgentNode = memo(function AgentNode({
  id,
  selected,
  dragging,
}: NodeProps<AgentFlowNode>) {
  const agent = useWorkspaceStore((state) => state.workspace?.agents.find((item) => item.id === id))
  const skillCount = useWorkspaceStore(
    (state) => state.workspace?.links.filter((link) => link.agentId === id).length ?? 0,
  )
  const analysis = useContext(RolesContext)
  const fx = useCanvasUi((state) => state.fxLevel)
  if (agent === undefined) return null
  const role = analysis.roles.get(id) ?? 'agent'
  const subCount = analysis.delegates.get(id)?.length ?? 0
  const connected = skillCount > 0 || role !== 'agent'
  const Icon = AGENT_ICON_COMPONENT[agent.icon]
  const color = AGENT_COLOR_HEX[agent.color]
  const extra = skillCount - MAX_DOTS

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
          <span className="agent-pill tabular">
            {skillCount} {skillCount === 1 ? 'skill' : 'skills'}
            {subCount > 0 && ` · ${subCount} ${subCount === 1 ? 'sub' : 'subs'}`}
          </span>
          <span className="agent-dots" aria-hidden="true">
            {Array.from({ length: Math.min(skillCount, MAX_DOTS) }, (_, index) => (
              <i key={index} />
            ))}
            {extra > 0 && <b className="tabular">+{extra}</b>}
          </span>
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
