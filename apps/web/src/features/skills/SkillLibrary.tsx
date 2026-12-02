import { AnimatePresence, motion } from 'motion/react'
import {
  Check,
  FileText,
  GripVertical,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { type Id, type Skill, type Workspace, validateWorkspace } from '@agentis/core'
import {
  giveSkillAccess,
  LIBRARY_WIDTH,
  SKILL_MIME,
  toggleLink,
  useCanvasCommands,
  useCanvasUi,
} from '@/features/canvas'
import { useWorkspaceStore } from '@/features/workspace'
import { DURATION, EASE, SPRING, useEffectsLevel } from '@/shared/motion'
import { AGENT_COLOR_HEX } from '@/shared/ui/agentVisuals'
import { IconButton } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { CONTROL_CLASS } from '@/shared/ui/Field'
import { Tooltip } from '@/shared/ui/Tooltip'

const SHARED_FROM = 3
const MAX_DOTS = 4

interface GroupSpec {
  id: 'shared' | 'specific' | 'unused'
  title: string
  accepts: (users: number) => boolean
}

const GROUPS: readonly GroupSpec[] = [
  { id: 'shared', title: 'Compartilhadas', accepts: (users) => users >= SHARED_FROM },
  { id: 'specific', title: 'Específicas', accepts: (users) => users > 0 && users < SHARED_FROM },
  { id: 'unused', title: 'Sem uso', accepts: (users) => users === 0 },
]

interface SkillRow {
  skill: Skill
  users: readonly Id[]
  issues: readonly string[]
}

function rowsOf(ws: Workspace): SkillRow[] {
  const users = new Map<Id, Id[]>()
  for (const link of ws.links)
    users.set(link.skillId, [...(users.get(link.skillId) ?? []), link.agentId])
  const issues = new Map<Id, string[]>()
  for (const issue of validateWorkspace(ws)) {
    if (issue.severity !== 'error' || issue.target.kind !== 'skill') continue
    issues.set(issue.target.id, [...(issues.get(issue.target.id) ?? []), issue.message])
  }
  return ws.skills.map((skill) => ({
    skill,
    users: users.get(skill.id) ?? [],
    issues: issues.get(skill.id) ?? [],
  }))
}

function matches(skill: Skill, term: string): boolean {
  if (term.length === 0) return true
  return [skill.name, skill.slug, skill.description].some((text) =>
    text.toLowerCase().includes(term),
  )
}

export function SkillLibrary() {
  const reduced = useEffectsLevel() === 'reduced'
  const collapsed = useCanvasUi((state) => state.libraryCollapsed)
  const setCollapsed = useCanvasUi((state) => state.setLibraryCollapsed)
  const ws = useWorkspaceStore((state) => state.workspace)
  const readOnly = useWorkspaceStore((state) => state.readOnly)
  const commands = useCanvasCommands()
  if (ws === null) return null
  const onCreate = readOnly
    ? null
    : () => {
        commands.addNode('skill')
      }

  return (
    <motion.aside
      aria-label="Biblioteca de skills"
      initial={false}
      animate={{ width: collapsed ? LIBRARY_WIDTH.collapsed : LIBRARY_WIDTH.open }}
      transition={reduced ? { duration: 0 } : SPRING.panel}
      className="bg-surface-1 shadow-float absolute top-14 bottom-3 left-3 z-20 flex flex-col overflow-hidden rounded-xl"
    >
      <AnimatePresence mode="wait" initial={false}>
        {collapsed ? (
          <LibraryRail
            key="rail"
            count={ws.skills.length}
            onExpand={() => {
              setCollapsed(false)
            }}
            onCreate={onCreate}
          />
        ) : (
          <LibraryPanel
            key="panel"
            ws={ws}
            onCollapse={() => {
              setCollapsed(true)
            }}
            onCreate={onCreate}
          />
        )}
      </AnimatePresence>
    </motion.aside>
  )
}

const swap = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: DURATION.base, ease: EASE.standard } },
  exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } },
}

interface LibraryRailProps {
  count: number
  onExpand: () => void
  onCreate: (() => void) | null
}

function LibraryRail({ count, onExpand, onCreate }: LibraryRailProps) {
  return (
    <motion.div {...swap} className="flex flex-col items-center gap-2 py-2.5">
      <IconButton
        label="Abrir skills"
        icon={<PanelLeftOpen size={16} aria-hidden="true" />}
        tooltipSide="bottom"
        onClick={onExpand}
      />
      <Tooltip label={`${count} ${count === 1 ? 'skill' : 'skills'}`} side="bottom">
        <button
          type="button"
          aria-label={`Abrir skills, ${count} no workflow`}
          onClick={onExpand}
          className="bg-skill/12 text-skill border-skill/35 hover:bg-skill/20 relative grid size-9 place-items-center rounded-lg border transition-colors duration-(--dur-fast)"
        >
          <FileText size={16} aria-hidden="true" />
          <span className="bg-surface-3 text-text border-border tabular absolute -right-1.5 -bottom-1.5 min-w-5 rounded-full border px-1 text-[10px] leading-4 font-semibold">
            {count}
          </span>
        </button>
      </Tooltip>
      {onCreate !== null && (
        <IconButton
          label="Nova skill"
          shortcut="S"
          icon={<Plus size={16} aria-hidden="true" />}
          tooltipSide="bottom"
          onClick={onCreate}
        />
      )}
    </motion.div>
  )
}

interface LibraryPanelProps {
  ws: Workspace
  onCollapse: () => void
  onCreate: (() => void) | null
}

function LibraryPanel({ ws, onCollapse, onCreate }: LibraryPanelProps) {
  const [query, setQuery] = useState('')
  const selection = useWorkspaceStore((state) => state.selection.nodeIds)
  const rows = useMemo(() => rowsOf(ws), [ws])
  const agents = useMemo(() => new Map(ws.agents.map((agent) => [agent.id, agent])), [ws.agents])
  const [onlyId] = selection
  const targetAgent =
    selection.length === 1 && onlyId !== undefined ? agents.get(onlyId) : undefined
  const selected = new Set(selection)
  const term = query.trim().toLowerCase()
  const visible = rows.filter((row) => matches(row.skill, term))
  const groups = GROUPS.map((group) => ({
    ...group,
    rows: visible.filter((row) => group.accepts(row.users.length)),
  })).filter((group) => group.rows.length > 0)

  return (
    <motion.div
      {...swap}
      className="flex min-h-0 flex-1 flex-col"
      style={{ width: LIBRARY_WIDTH.open }}
    >
      <div className="border-border flex flex-col gap-2.5 border-b px-3 pt-3 pb-3">
        <div className="flex items-center gap-1">
          <h2 className="font-display flex-1 pl-1 text-[15px] font-semibold tracking-tight">
            Skills
            <span className="text-text-3 tabular ml-2 text-xs font-medium">{ws.skills.length}</span>
          </h2>
          {onCreate !== null && (
            <IconButton
              label="Nova skill"
              shortcut="S"
              icon={<Plus size={16} aria-hidden="true" />}
              onClick={onCreate}
            />
          )}
          <IconButton
            label="Recolher skills"
            icon={<PanelLeftClose size={16} aria-hidden="true" />}
            onClick={onCollapse}
          />
        </div>
        <label className="relative block">
          <Search
            size={14}
            aria-hidden="true"
            className="text-text-3 pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"
          />
          <input
            type="search"
            aria-label="Buscar skill"
            placeholder="Buscar skill"
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query.length > 0) {
                event.stopPropagation()
                setQuery('')
              }
            }}
            className={cn(CONTROL_CLASS, 'h-8 pl-8')}
          />
        </label>
        <p className="text-text-3 px-1 text-xs leading-relaxed">
          {onCreate === null ? (
            'Cópia da comunidade: as skills ficam só para leitura.'
          ) : targetAgent === undefined ? (
            'Arraste uma skill até um agente para dar acesso.'
          ) : (
            <>
              Use <Plus size={11} className="inline align-[-1px]" aria-label="mais" /> para dar
              acesso a <span className="text-text font-medium">{targetAgent.name}</span>, ou arraste
              até qualquer agente.
            </>
          )}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-1 pb-3">
        {ws.skills.length === 0 ? (
          <div className="text-text-3 border-border m-2 flex flex-col items-center gap-2 rounded-lg border border-dashed px-3 py-5 text-center text-xs">
            <FileText size={18} className="text-skill" aria-hidden="true" />
            Nenhuma skill ainda.
            {onCreate !== null && (
              <button
                type="button"
                onClick={onCreate}
                className="text-skill font-medium hover:underline"
              >
                Criar a primeira skill
              </button>
            )}
          </div>
        ) : groups.length === 0 ? (
          <p className="text-text-3 px-2 py-4 text-xs">Nenhuma skill com «{query.trim()}».</p>
        ) : (
          groups.map((group) => (
            <section key={group.id} aria-labelledby={`skill-group-${group.id}`} className="mt-3">
              <h3
                id={`skill-group-${group.id}`}
                className="text-text-3 mb-1 flex justify-between px-2 text-[10.5px] font-semibold tracking-[0.08em] uppercase"
              >
                <span>{group.title}</span>
                <span className="tabular">{group.rows.length}</span>
              </h3>
              <ul className="flex flex-col gap-0.5">
                <AnimatePresence initial={false}>
                  {group.rows.map((row) => (
                    <SkillItem
                      key={row.skill.id}
                      row={row}
                      agents={agents}
                      selected={selected.has(row.skill.id)}
                      targetAgentId={onCreate === null ? null : (targetAgent?.id ?? null)}
                      targetAgentName={targetAgent?.name ?? ''}
                      readOnly={onCreate === null}
                    />
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          ))
        )}
      </div>
    </motion.div>
  )
}

interface SkillItemProps {
  row: SkillRow
  agents: ReadonlyMap<Id, Workspace['agents'][number]>
  selected: boolean
  targetAgentId: Id | null
  targetAgentName: string
  readOnly: boolean
}

function SkillItem({
  row,
  agents,
  selected,
  targetAgentId,
  targetAgentName,
  readOnly,
}: SkillItemProps) {
  const { skill, users, issues } = row
  const ref = useRef<HTMLLIElement>(null)
  const dragging = useCanvasUi((state) => state.draggingSkillId === skill.id)
  const linked = targetAgentId !== null && users.includes(targetAgentId)
  const dots = users.slice(0, MAX_DOTS).map((id) => agents.get(id))

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  return (
    <motion.li
      ref={ref}
      layout="position"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: dragging ? 0.4 : 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
      transition={{ duration: DURATION.base, ease: EASE.standard }}
    >
      <div
        draggable={!readOnly}
        onDragStart={(event) => {
          if (readOnly) return
          event.dataTransfer.setData(SKILL_MIME, skill.id)
          event.dataTransfer.effectAllowed = 'link'
          useCanvasUi.getState().startSkillDrag(skill.id)
        }}
        onDragEnd={() => {
          useCanvasUi.getState().endSkillDrag()
        }}
        onPointerEnter={() => {
          useCanvasUi.getState().setHoveredSkill(skill.id)
        }}
        onPointerLeave={() => {
          useCanvasUi.getState().setHoveredSkill(null)
        }}
        className={cn(
          'group relative flex items-center gap-2 rounded-lg border border-transparent py-1.5 pr-1.5 pl-1 transition-colors duration-(--dur-fast)',
          !readOnly && 'cursor-grab active:cursor-grabbing',
          'hover:bg-surface-2 hover:border-border',
          selected && 'bg-skill/10 border-skill/35 hover:bg-skill/12',
        )}
      >
        <GripVertical
          size={14}
          aria-hidden="true"
          className={cn(
            'text-text-3 shrink-0 opacity-0 transition-opacity duration-(--dur-fast)',
            !readOnly && 'group-hover:opacity-100',
          )}
        />
        <button
          type="button"
          onClick={() => {
            useWorkspaceStore.getState().select({ nodeIds: [skill.id], linkIds: [] })
          }}
          aria-label={`Editar ${skill.name}, usada por ${users.length} ${users.length === 1 ? 'agente' : 'agentes'}`}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <span className="bg-skill/12 text-skill border-skill/35 grid size-7 shrink-0 place-items-center rounded-lg border">
            <FileText size={14} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-mono text-[12.5px] font-medium tracking-tight">
              {skill.name}
            </span>
            <span className="text-text-3 block truncate text-[11.5px]">
              {skill.description.length > 0 ? skill.description : 'Sem descrição ainda.'}
            </span>
          </span>
        </button>
        <span className="flex shrink-0 items-center gap-1.5">
          {issues.length > 0 && (
            <Tooltip label={issues.join(' ')} side="top">
              <TriangleAlert
                size={13}
                className="text-warn"
                aria-label={`Pendências: ${issues.join(' ')}`}
              />
            </Tooltip>
          )}
          <span className="flex" aria-hidden="true">
            {dots.map((agent, index) => (
              <i
                key={agent?.id ?? index}
                className="border-surface-1 -ml-1 size-2 rounded-full border-[1.5px]"
                style={{ background: AGENT_COLOR_HEX[agent?.color ?? 'cyan'] }}
              />
            ))}
          </span>
          <span
            className={cn(
              'tabular min-w-6 text-right font-mono text-[11px]',
              users.length === 0 ? 'text-warn' : 'text-text-2',
            )}
          >
            ×{users.length}
          </span>
          {targetAgentId !== null && (
            <IconButton
              label={linked ? `Tirar de ${targetAgentName}` : `Dar acesso a ${targetAgentName}`}
              icon={
                linked ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Plus size={14} aria-hidden="true" />
                )
              }
              tooltipSide="top"
              onClick={() => {
                if (linked) toggleLink(targetAgentId, skill.id)
                else giveSkillAccess(targetAgentId, skill.id)
              }}
              className={cn('size-7', linked && 'text-skill')}
            />
          )}
        </span>
      </div>
    </motion.li>
  )
}
