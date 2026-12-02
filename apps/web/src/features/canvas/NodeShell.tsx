import { Handle, useConnection, type ConnectionState } from '@xyflow/react'
import { motion } from 'motion/react'
import { TriangleAlert } from 'lucide-react'
import { memo, useContext, type CSSProperties, type ReactNode } from 'react'
import type { AgentRole, Id } from '@agentis/core'
import { useWorkspaceStore } from '@/features/workspace'
import { DURATION, EASE, SPRING, useEffectsLevel } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { Tooltip } from '@/shared/ui/Tooltip'
import { useUiSignals } from '@/shared/ui/uiSignals'
import { useCanvasUi } from './canvasUiStore'
import { delegationClosesCycle, resolveConnection } from './connectionRules'
import type { HandleSpec } from './handles'
import { CascadeContext, IssuesContext } from './nodeContexts'

type ConnectionRole = 'idle' | 'source' | 'candidate' | 'valid' | 'invalid'

interface ConnectionHint {
  role: ConnectionRole
  label: string | null
  warn: boolean
  delegation: boolean
}

const IDLE_HINT: ConnectionHint = { role: 'idle', label: null, warn: false, delegation: false }

function endpointsOf(
  connection: Extract<ConnectionState, { inProgress: true }>,
  otherId: Id,
): { source: Id; target: Id } {
  return connection.fromHandle.type === 'source'
    ? { source: connection.fromNode.id, target: otherId }
    : { source: otherId, target: connection.fromNode.id }
}

function invalidLabel(reason: string, kind: 'link' | 'delegation' | undefined): string {
  if (reason === 'self') return 'Um agente não delega a si mesmo'
  if (reason === 'duplicate') return kind === 'delegation' ? 'Já delega' : 'Já tem acesso'
  return 'Não permitido'
}

function hintOf(connection: ConnectionState, id: Id, kind: 'agent' | 'skill'): ConnectionHint {
  if (!connection.inProgress) return IDLE_HINT
  const fromId = connection.fromNode.id
  const fromKind = connection.fromNode.type
  if (connection.toNode?.id === id) {
    const ws = useWorkspaceStore.getState().workspace
    if (ws === null) return IDLE_HINT
    const { source, target } = endpointsOf(connection, id)
    const verdict = resolveConnection(ws, { source, target })
    if (!verdict.ok) {
      return {
        role: 'invalid',
        label: invalidLabel(verdict.reason, verdict.kind),
        warn: false,
        delegation: verdict.kind === 'delegation',
      }
    }
    if (verdict.kind === 'delegation') {
      const cycle = delegationClosesCycle(ws, verdict.fromAgentId, verdict.toAgentId)
      return {
        role: 'valid',
        label: cycle ? 'Cria ciclo, permitido com aviso' : 'Delegar para o agente',
        warn: cycle,
        delegation: true,
      }
    }
    return { role: 'valid', label: 'Dar acesso à skill', warn: false, delegation: false }
  }
  if (fromId === id) return { ...IDLE_HINT, role: 'source' }
  const candidate = kind === 'agent' || fromKind === 'agent'
  return candidate
    ? { ...IDLE_HINT, role: 'candidate', delegation: kind === 'agent' && fromKind === 'agent' }
    : IDLE_HINT
}

interface NodeShellProps {
  id: Id
  kind: 'agent' | 'skill'
  accent: string
  selected: boolean
  dragging: boolean
  children: ReactNode
  handles: readonly HandleSpec[]
  lonely: boolean
  role?: AgentRole
  skillState?: SkillState
}

export type SkillState = 'uses' | 'dim' | 'candidate' | 'over' | 'has'

const SKILL_LABEL: Partial<Record<SkillState, string>> = {
  over: 'Soltar para dar acesso',
  has: 'Já tem acesso',
}

export const NodeShell = memo(function NodeShell({
  id,
  kind,
  accent,
  selected,
  dragging,
  children,
  handles,
  lonely,
  role: agentRole,
  skillState,
}: NodeShellProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const fresh = useCanvasUi((state) => state.freshNodeIds.has(id))
  const leaving = useCanvasUi((state) => state.leavingNodeIds.has(id))
  const pings = useCanvasUi((state) => state.pings[id] ?? 0)
  const cascade = useContext(CascadeContext).get(id)
  const issues = useContext(IssuesContext).get(id)
  const hint = useConnection((connection) => hintOf(connection, id, kind))
  const role = hint.role
  const selectedCount = useWorkspaceStore((state) => state.selection.nodeIds.length)
  const requestNameFocus = useUiSignals((state) => state.requestNameFocus)

  const entering = fresh || cascade !== undefined
  const useFade = reduced || cascade?.mode === 'fade'
  const initial = !entering ? false : useFade ? { opacity: 0 } : { opacity: 0, scale: 0.86, y: 8 }
  const delay = cascade?.delay ?? 0
  const animate = leaving
    ? {
        opacity: 0,
        scale: reduced ? 1 : 0.92,
        transition: { duration: reduced ? 0.08 : 0.16, ease: EASE.exit },
      }
    : {
        opacity: 1,
        scale: dragging && !reduced ? 1.03 : 1,
        y: 0,
        transition: useFade
          ? { duration: reduced ? 0.08 : DURATION.base, ease: EASE.standard, delay }
          : { ...SPRING.node, delay },
      }

  const style = { '--accent': accent } as CSSProperties
  const label = hint.label ?? (skillState === undefined ? null : (SKILL_LABEL[skillState] ?? null))

  return (
    <motion.div
      initial={initial}
      animate={animate}
      className="node-enter"
      onKeyDown={(event) => {
        if (event.key === 'Enter') requestNameFocus(id)
      }}
    >
      <div
        style={style}
        data-kind={kind}
        data-conn={role}
        data-role={agentRole}
        data-warn={hint.warn ? '' : undefined}
        data-flavor={hint.delegation ? 'delegation' : undefined}
        data-skill={skillState}
        className={cn(
          'node',
          selected && 'is-selected',
          dragging && 'is-dragging',
          issues !== undefined && issues.length > 0 && 'has-error',
        )}
      >
        {selected && selectedCount <= 3 && (
          <span className="node-sweep" aria-hidden="true">
            <i />
          </span>
        )}
        {entering && !useFade && <span className="node-materialize" aria-hidden="true" />}
        {pings > 0 && <span key={pings} className="node-ping" aria-hidden="true" />}
        {children}
        {issues !== undefined && issues.length > 0 && (
          <div className="node-error nodrag">
            <Tooltip label={issues.join(' ')} side="top">
              <span
                className="node-error-badge"
                role="img"
                aria-label={`Pendências: ${issues.join(' ')}`}
              >
                <TriangleAlert size={12} aria-hidden="true" />
              </span>
            </Tooltip>
          </div>
        )}
        {label !== null && <span className="node-conn-label">{label}</span>}
        {handles.map((handle) => (
          <Handle
            key={handle.id}
            id={handle.id}
            type={handle.type}
            position={handle.position}
            className={cn(
              'node-handle',
              handle.id === 'in' && kind === 'agent' && 'is-entry',
              lonely && handle.type === 'source' && 'is-lonely',
              lonely && kind === 'skill' && 'is-lonely',
              fresh && handle.type === 'target' && 'is-ping',
            )}
          />
        ))}
      </div>
    </motion.div>
  )
})
