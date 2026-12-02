import { ArrowDownToLine, FileText, Plug } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  type AgentPatch,
  analyzeDelegations,
  slugAfterRename,
  slugify,
  uniqueSlug,
  validateWorkspace,
} from '@agentis/core'
import { createConnected, giveSkillAccess, SKILL_MIME, useCanvasUi } from '@/features/canvas'
import { useWorkspaceStore } from '@/features/workspace'
import { AGENT_COLOR_HEX, AGENT_ICON_COMPONENT } from '@/shared/ui/agentVisuals'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { DraftField, FieldShell } from '@/shared/ui/Field'
import { InspectorHeader } from '@/shared/ui/InspectorHeader'
import { IssueList } from '@/shared/ui/IssueList'
import { LinkPicker } from '@/shared/ui/LinkPicker'
import { RoleBadge } from '@/shared/ui/RoleBadge'
import { LazyMarkdownEditor } from '@/shared/ui/LazyMarkdownEditor'
import { TabPanel } from '@/shared/ui/TabPanel'
import { Tabs, type TabItem } from '@/shared/ui/Tabs'
import { useUiSignals } from '@/shared/ui/uiSignals'
import { ColorSwatches } from './ColorSwatches'
import { DelegationPanel } from './DelegationPanel'
import { IconPicker } from './IconPicker'
import { ToolsInput } from './ToolsInput'

type AgentTab = 'general' | 'instructions' | 'team' | 'skills' | 'advanced'

const MODEL_SUGGESTIONS = ['inherit', 'sonnet', 'opus', 'haiku']

interface AgentInspectorProps {
  agentId: string
  onClose: () => void
  onDelete: () => void
  onToggleLink: (agentId: string, skillId: string) => void
  onFocusNode: (id: string) => void
}

export function AgentInspector({
  agentId,
  onClose,
  onDelete,
  onToggleLink,
  onFocusNode,
}: AgentInspectorProps) {
  const workspace = useWorkspaceStore((state) => state.workspace)
  const readOnly = useWorkspaceStore((state) => state.readOnly)
  const updateAgent = useWorkspaceStore((state) => state.updateAgent)
  const nameFocus = useUiSignals((state) => state.nameFocus)
  const clearNameFocus = useUiSignals((state) => state.clearNameFocus)
  const linkRequest = useUiSignals((state) => state.linkPicker)
  const clearLinkPicker = useUiSignals((state) => state.clearLinkPicker)
  const [tab, setTab] = useState<AgentTab>('general')
  const [seenLinkSeq, setSeenLinkSeq] = useState(0)

  if (linkRequest.nodeId === agentId && linkRequest.seq !== seenLinkSeq) {
    setSeenLinkSeq(linkRequest.seq)
    setTab('skills')
  }

  const nameFocusSeq = nameFocus.nodeId === agentId ? nameFocus.seq : 0
  const linkFocusSeq = linkRequest.nodeId === agentId ? linkRequest.seq : 0
  const [pendingNameFocus, setPendingNameFocus] = useState(0)
  if (nameFocusSeq !== 0 && nameFocusSeq !== pendingNameFocus) {
    setPendingNameFocus(nameFocusSeq)
    setTab('general')
  }

  useEffect(() => {
    if (nameFocusSeq > 0) clearNameFocus()
    if (linkFocusSeq > 0) clearLinkPicker()
  }, [nameFocusSeq, linkFocusSeq, clearNameFocus, clearLinkPicker])

  const agent = workspace?.agents.find((item) => item.id === agentId)
  if (workspace === null || agent === undefined) return null

  const linkedIds = workspace.links
    .filter((link) => link.agentId === agentId)
    .map((link) => link.skillId)
  const messages = validateWorkspace(workspace)
    .filter((issue) => issue.severity === 'error' && issue.target.id === agentId)
    .map((issue) => issue.message)
  const Icon = AGENT_ICON_COMPONENT[agent.icon]
  const analysis = analyzeDelegations(workspace)
  const role = analysis.roles.get(agentId) ?? 'agent'
  const teamCount =
    (analysis.delegates.get(agentId)?.length ?? 0) + (analysis.callers.get(agentId)?.length ?? 0)

  function commit(patch: AgentPatch, group?: string): string | null {
    const result = updateAgent(agentId, patch, group === undefined ? undefined : { group })
    return result.ok ? null : result.error.message
  }

  function syncSlugWithName(): void {
    const latest = useWorkspaceStore.getState().workspace
    const current = latest?.agents.find((item) => item.id === agentId)
    if (latest === null || current === undefined) return
    const taken = latest.agents.filter((item) => item.id !== agentId).map((item) => item.slug)
    const next = slugAfterRename('agent', current.slug, current.name, taken)
    if (next !== null) commit({ slug: next })
  }

  const tabs: TabItem<AgentTab>[] = [
    { id: 'general', label: 'Geral' },
    { id: 'instructions', label: 'Instruções' },
    { id: 'team', label: 'Equipe', badge: teamCount },
    { id: 'skills', label: 'Skills', badge: linkedIds.length },
    { id: 'advanced', label: 'Avançado' },
  ]

  return (
    <div className="flex h-full flex-col">
      <InspectorHeader
        kind="agent"
        name={agent.name}
        accent={AGENT_COLOR_HEX[agent.color]}
        avatar={<Icon size={20} aria-hidden="true" />}
        onClose={onClose}
        {...(readOnly ? {} : { onDelete })}
        badge={<RoleBadge role={role} accent={AGENT_COLOR_HEX[agent.color]} size="md" />}
      />
      <IssueList messages={messages} />
      <Tabs label="Seções do agente" tabs={tabs} value={tab} onChange={setTab} />
      <fieldset
        disabled={readOnly}
        aria-label={readOnly ? 'Somente leitura' : undefined}
        className="min-h-0 min-w-0 flex-1 overflow-y-auto"
      >
        {tab === 'general' && (
          <TabPanel id="general">
            <DraftField
              label="Nome"
              value={agent.name}
              focusSeq={nameFocusSeq}
              onCommit={(value) => commit({ name: value })}
              onBlur={syncSlugWithName}
            />
            <DraftField
              label="Quando usar"
              value={agent.description}
              multiline
              placeholder="Descreva em uma frase quando este agente deve ser acionado."
              hint={`${agent.description.length}/1024`}
              onCommit={(value) => commit({ description: value })}
            />
            <ColorSwatches value={agent.color} onChange={(color) => commit({ color }, 'color')} />
            <IconPicker
              value={agent.icon}
              color={agent.color}
              onChange={(icon) => commit({ icon }, 'icon')}
            />
            <DraftField
              label="Modelo"
              value={agent.model}
              list="agent-models"
              mono
              placeholder="inherit"
              hint="Texto livre. Vazio herda o modelo da ferramenta."
              onCommit={(value) => commit({ model: value })}
            />
            <datalist id="agent-models">
              {MODEL_SUGGESTIONS.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
            <DraftField
              label="Identificador (slug)"
              value={agent.slug}
              mono
              hint={`Nome do arquivo do agente: agents/${agent.slug}.md`}
              onCommit={(value) => commit({ slug: value })}
              aside={
                <Button
                  variant="ghost"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => {
                    const taken = workspace.agents
                      .filter((item) => item.id !== agentId)
                      .map((item) => item.slug)
                    commit({ slug: uniqueSlug(slugify(agent.name, 'agente'), taken) })
                  }}
                >
                  Gerar do nome
                </Button>
              }
            />
          </TabPanel>
        )}
        {tab === 'instructions' && (
          <TabPanel id="instructions">
            <LazyMarkdownEditor
              label="Instruções (system prompt)"
              value={agent.instructions}
              placeholder="# Papel&#10;Explique quem este agente é e como ele trabalha."
              hint="Markdown. É o corpo do arquivo do agente."
              onCommit={(value) => commit({ instructions: value })}
            />
          </TabPanel>
        )}
        {tab === 'team' && (
          <TabPanel id="team">
            <DelegationPanel workspace={workspace} agentId={agentId} onFocusNode={onFocusNode} />
          </TabPanel>
        )}
        {tab === 'skills' && (
          <TabPanel id="skills">
            <SkillDropZone agentId={agentId} />
            <FieldShell label="Skills que este agente acessa" htmlFor="agent-skill-picker">
              <LinkPicker
                options={workspace.skills.map((skill) => ({
                  id: skill.id,
                  label: skill.name,
                  hint: skill.slug,
                }))}
                linkedIds={linkedIds}
                onToggle={(skillId) => {
                  onToggleLink(agentId, skillId)
                }}
                onFocusItem={onFocusNode}
                placeholder="Ligar skill…"
                inputLabel="Ligar skill"
                emptyTitle="Nenhuma skill ligada"
                emptyIcon={<Plug size={16} aria-hidden="true" />}
                focusSeq={linkFocusSeq}
                chipTone="skill"
                noOptionsLabel="Ainda não há skills neste workspace. Crie uma na biblioteca de skills (tecla S)."
                action={
                  <Button
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => {
                      createConnected('skill', agentId)
                    }}
                  >
                    <FileText size={13} aria-hidden="true" />
                    Nova skill ligada
                  </Button>
                }
              />
            </FieldShell>
          </TabPanel>
        )}
        {tab === 'advanced' && (
          <TabPanel id="advanced">
            <ToolsInput tools={agent.tools} onChange={(tools) => commit({ tools })} />
          </TabPanel>
        )}
      </fieldset>
    </div>
  )
}

function SkillDropZone({ agentId }: { agentId: string }) {
  const dragging = useCanvasUi((state) => state.draggingSkillId !== null)
  const [over, setOver] = useState(false)
  return (
    <div
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(SKILL_MIME)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'link'
        setOver(true)
      }}
      onDragLeave={() => {
        setOver(false)
      }}
      onDrop={(event) => {
        const skillId = event.dataTransfer.getData(SKILL_MIME)
        setOver(false)
        if (skillId.length === 0) return
        event.preventDefault()
        useCanvasUi.getState().endSkillDrag()
        giveSkillAccess(agentId, skillId)
      }}
      className={cn(
        'text-text-3 border-border-strong flex flex-col items-center gap-1.5 rounded-lg border-[1.5px] border-dashed px-3 py-4 text-center text-xs transition-colors duration-(--dur-fast)',
        dragging && 'border-skill/50 bg-skill/5 text-text-2',
        over && 'border-skill bg-skill/15 text-text border-solid',
      )}
    >
      <ArrowDownToLine size={16} className="text-skill" aria-hidden="true" />
      {over ? 'Soltar para dar acesso' : 'Arraste uma skill da biblioteca para cá'}
    </div>
  )
}
