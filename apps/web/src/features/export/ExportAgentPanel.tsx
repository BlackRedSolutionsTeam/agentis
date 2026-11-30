import { Bot, Link2, Network, RefreshCcw, Sparkles } from 'lucide-react'
import { CURRENT_AGENT_FILE_VERSION, type Workspace } from '@agentis/core'
import { StatTile } from '@/shared/ui/StatTile'
import { formatBytes } from '@agentis/core/export'

interface ExportAgentPanelProps {
  workspace: Workspace
  bytes: number
  problemCount: number
}

export function ExportAgentPanel({ workspace, bytes, problemCount }: ExportAgentPanelProps) {
  return (
    <div className="flex flex-1 flex-col gap-4 px-6 pb-3">
      <p className="text-text-2 text-[13px]">
        Backup editável do workspace inteiro: agentes, skills, ligações, delegações e posições no
        canvas. Abra de novo no Agentis com Importar ou arrastando o arquivo para a janela.
      </p>
      <div className="grid grid-cols-4 gap-2">
        <StatTile
          icon={<Bot size={15} aria-hidden="true" />}
          value={workspace.agents.length}
          singular="agente"
          plural="agentes"
        />
        <StatTile
          icon={<Sparkles size={15} aria-hidden="true" />}
          value={workspace.skills.length}
          singular="skill"
          plural="skills"
        />
        <StatTile
          icon={<Link2 size={15} aria-hidden="true" />}
          value={workspace.links.length}
          singular="ligação"
          plural="ligações"
        />
        <StatTile
          icon={<Network size={15} aria-hidden="true" />}
          value={workspace.delegations.length}
          singular="delegação"
          plural="delegações"
        />
      </div>
      <dl className="bg-surface-2 border-border grid grid-cols-2 gap-y-2 rounded-lg border px-4 py-3 text-xs">
        <dt className="text-text-3">Tamanho</dt>
        <dd className="tabular text-right font-mono">{formatBytes(bytes)}</dd>
        <dt className="text-text-3">Versão do formato</dt>
        <dd className="tabular text-right font-mono">v{CURRENT_AGENT_FILE_VERSION}</dd>
      </dl>
      {problemCount > 0 && (
        <p className="text-text-3 flex items-center gap-2 text-xs">
          <RefreshCcw size={13} aria-hidden="true" />
          {problemCount === 1 ? '1 problema' : `${problemCount} problemas`} no workspace não
          bloqueia o .agent: rascunhos incompletos são aceitos.
        </p>
      )}
    </div>
  )
}
