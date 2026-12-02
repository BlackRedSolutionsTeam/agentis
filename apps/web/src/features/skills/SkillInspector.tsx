import { ChevronRight, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  slugAfterRename,
  slugify,
  uniqueSlug,
  validateWorkspace,
  type SkillPatch,
} from '@agentis/core'
import { useWorkspaceStore } from '@/features/workspace'
import { SKILL_COLOR_HEX } from '@/shared/ui/agentVisuals'
import { AGENT_ICON_COMPONENT } from '@/shared/ui/agentVisuals'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { DraftField, FieldShell } from '@/shared/ui/Field'
import { InspectorHeader } from '@/shared/ui/InspectorHeader'
import { IssueList } from '@/shared/ui/IssueList'
import { LinkPicker } from '@/shared/ui/LinkPicker'
import { LazyMarkdownEditor } from '@/shared/ui/LazyMarkdownEditor'
import { TabPanel } from '@/shared/ui/TabPanel'
import { Tabs, type TabItem } from '@/shared/ui/Tabs'
import { useUiSignals } from '@/shared/ui/uiSignals'
import { SkillFiles } from './SkillFiles'

type SkillTab = 'general' | 'instructions' | 'files' | 'agents'

interface SkillInspectorProps {
  skillId: string
  onClose: () => void
  onDelete: () => void
  onToggleLink: (agentId: string, skillId: string) => void
  onFocusNode: (id: string) => void
}

function nextFilePath(paths: readonly string[]): string {
  const taken = new Set(paths.map((path) => path.toLowerCase()))
  for (let n = 1; ; n += 1) {
    const candidate = `references/arquivo-${n}.md`
    if (!taken.has(candidate)) return candidate
  }
}

export function SkillInspector({
  skillId,
  onClose,
  onDelete,
  onToggleLink,
  onFocusNode,
}: SkillInspectorProps) {
  const workspace = useWorkspaceStore((state) => state.workspace)
  const readOnly = useWorkspaceStore((state) => state.readOnly)
  const updateSkill = useWorkspaceStore((state) => state.updateSkill)
  const addSkillFile = useWorkspaceStore((state) => state.addSkillFile)
  const updateSkillFile = useWorkspaceStore((state) => state.updateSkillFile)
  const removeSkillFile = useWorkspaceStore((state) => state.removeSkillFile)
  const nameFocus = useUiSignals((state) => state.nameFocus)
  const clearNameFocus = useUiSignals((state) => state.clearNameFocus)
  const [tab, setTab] = useState<SkillTab>('general')
  const [frontmatterOpen, setFrontmatterOpen] = useState(false)
  const [seenNameFocus, setSeenNameFocus] = useState(0)

  const nameFocusSeq = nameFocus.nodeId === skillId ? nameFocus.seq : 0
  if (nameFocusSeq !== 0 && nameFocusSeq !== seenNameFocus) {
    setSeenNameFocus(nameFocusSeq)
    setTab('general')
  }

  useEffect(() => {
    if (nameFocusSeq > 0) clearNameFocus()
  }, [nameFocusSeq, clearNameFocus])

  const skill = workspace?.skills.find((item) => item.id === skillId)
  if (workspace === null || skill === undefined) return null

  const users = workspace.links
    .filter((link) => link.skillId === skillId)
    .map((link) => link.agentId)
  const messages = validateWorkspace(workspace)
    .filter((issue) => issue.severity === 'error' && issue.target.id === skillId)
    .map((issue) => issue.message)

  function commit(patch: SkillPatch): string | null {
    const result = updateSkill(skillId, patch)
    return result.ok ? null : result.error.message
  }

  function syncSlugWithName(): void {
    const latest = useWorkspaceStore.getState().workspace
    const current = latest?.skills.find((item) => item.id === skillId)
    if (latest === null || current === undefined) return
    const taken = latest.skills.filter((item) => item.id !== skillId).map((item) => item.slug)
    const next = slugAfterRename('skill', current.slug, current.name, taken)
    if (next !== null) commit({ slug: next })
  }

  function failure(result: { ok: boolean; error?: { message: string } }): string | null {
    return result.ok ? null : (result.error?.message ?? 'Não foi possível salvar.')
  }

  const tabs: TabItem<SkillTab>[] = [
    { id: 'general', label: 'Geral' },
    { id: 'instructions', label: 'Instruções' },
    { id: 'files', label: 'Arquivos', badge: skill.files.length },
    { id: 'agents', label: 'Agentes', badge: users.length },
  ]
  const FileIcon = AGENT_ICON_COMPONENT['file-text']

  return (
    <div className="flex h-full flex-col">
      <InspectorHeader
        kind="skill"
        name={skill.name}
        accent={SKILL_COLOR_HEX}
        avatar={<FileIcon size={20} aria-hidden="true" />}
        onClose={onClose}
        {...(readOnly ? {} : { onDelete })}
      />
      <IssueList messages={messages} />
      <Tabs label="Seções da skill" tabs={tabs} value={tab} onChange={setTab} />
      <fieldset
        disabled={readOnly}
        aria-label={readOnly ? 'Somente leitura' : undefined}
        className="min-h-0 min-w-0 flex-1 overflow-y-auto"
      >
        {tab === 'general' && (
          <TabPanel id="general">
            <DraftField
              label="Nome"
              value={skill.name}
              focusSeq={nameFocusSeq}
              onCommit={(value) => commit({ name: value })}
              onBlur={syncSlugWithName}
            />
            <DraftField
              label="Quando usar esta skill"
              value={skill.description}
              multiline
              placeholder="Descreva em uma frase quando esta skill deve ser usada."
              hint={`${skill.description.length}/1024`}
              onCommit={(value) => commit({ description: value })}
            />
            <DraftField
              label="Identificador (slug)"
              value={skill.slug}
              mono
              hint={`Pasta da skill: skills/${skill.slug}/SKILL.md`}
              onCommit={(value) => commit({ slug: value })}
              aside={
                <Button
                  variant="ghost"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => {
                    const taken = workspace.skills
                      .filter((item) => item.id !== skillId)
                      .map((item) => item.slug)
                    commit({ slug: uniqueSlug(slugify(skill.name, 'skill'), taken) })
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
            <div className="border-border rounded-md border">
              <button
                type="button"
                aria-expanded={frontmatterOpen}
                onClick={() => {
                  setFrontmatterOpen(!frontmatterOpen)
                }}
                className="text-text-3 hover:text-text flex h-8 w-full items-center gap-1.5 px-2.5 text-xs transition-colors duration-(--dur-fast)"
              >
                <ChevronRight
                  size={14}
                  aria-hidden="true"
                  className={cn(
                    'transition-transform duration-(--dur) ease-(--ease)',
                    frontmatterOpen && 'rotate-90',
                  )}
                />
                Cabeçalho gerado (frontmatter)
              </button>
              <div
                className="grid transition-[grid-template-rows] duration-(--dur) ease-(--ease)"
                style={{ gridTemplateRows: frontmatterOpen ? '1fr' : '0fr' }}
              >
                <div className="overflow-hidden">
                  <pre className="text-text-3 border-border border-t px-2.5 py-2 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
                    {`---\nname: ${skill.slug}\ndescription: ${skill.description.length > 0 ? skill.description : '(falta a descrição)'}\n---`}
                  </pre>
                </div>
              </div>
            </div>
            <LazyMarkdownEditor
              label="Instruções (corpo do SKILL.md)"
              value={skill.instructions}
              placeholder="# Quando usar&#10;Escreva o passo a passo que o agente deve seguir."
              hint="Markdown. Skills com mais de 500 linhas geram um aviso."
              onCommit={(value) => commit({ instructions: value })}
            />
          </TabPanel>
        )}
        {tab === 'files' && (
          <TabPanel id="files">
            <SkillFiles
              files={skill.files}
              onAdd={() =>
                failure(
                  addSkillFile(skillId, {
                    path: nextFilePath(skill.files.map((file) => file.path)),
                  }),
                )
              }
              onPath={(fileId, path) => failure(updateSkillFile(skillId, fileId, { path }))}
              onContent={(fileId, content) =>
                failure(updateSkillFile(skillId, fileId, { content }))
              }
              onRemove={(fileId) => {
                removeSkillFile(skillId, fileId)
              }}
            />
          </TabPanel>
        )}
        {tab === 'agents' && (
          <TabPanel id="agents">
            <FieldShell
              label={`Usada por ${users.length} ${users.length === 1 ? 'agente' : 'agentes'}`}
              htmlFor="skill-agent-picker"
            >
              <LinkPicker
                options={workspace.agents.map((agent) => ({
                  id: agent.id,
                  label: agent.name,
                  hint: agent.slug,
                }))}
                linkedIds={users}
                onToggle={(agentId) => {
                  onToggleLink(agentId, skillId)
                }}
                onFocusItem={onFocusNode}
                placeholder="Ligar a um agente…"
                inputLabel="Ligar a um agente"
                emptyTitle="Skill solta. Ninguém a acessa."
                emptyIcon={<TriangleAlert size={16} className="text-warn" aria-hidden="true" />}
                chipTone="agent"
                noOptionsLabel="Ainda não há agentes neste workspace. Crie um pelo painel inferior (tecla A)."
              />
            </FieldShell>
          </TabPanel>
        )}
      </fieldset>
    </div>
  )
}
