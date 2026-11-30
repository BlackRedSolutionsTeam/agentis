import type { ExportTargetId } from '../../types'
import type { ExportTarget, ExportWarning } from '../types'
import { INSTRUCTIONS_BEGIN, INSTRUCTIONS_END } from './instructionsIndex'
import { inlineMarkdown } from './text'

export const README_PATH = '.agentis/LEIA-ME.md'

export interface ReadmeInput {
  workspaceName: string
  appName: string
  appVersion: string
  exportedAt: string
  targets: readonly ExportTarget[]
  agentFilePath: string
  warnings: readonly ExportWarning[]
  hasDelegation: boolean
}

const TARGET_NOTES: Record<ExportTargetId, string> = {
  'claude-code':
    'Claude Code: o vínculo agente e skill é nativo (campo `skills:` do agente, que pré-carrega o conteúdo das skills).',
  codex:
    'Codex: não há vínculo nativo. As skills ligadas ficam citadas no fim do `developer_instructions` de cada agente. O `AGENTS.md` acima de 32 KiB é cortado.',
  cursor:
    'Cursor: não há vínculo nativo. As skills ligadas ficam citadas no fim das instruções de cada agente.',
  'gemini-cli':
    'Gemini CLI: não há vínculo nativo. As skills ligadas ficam citadas no fim das instruções de cada agente. Depois de copiar os arquivos, reinicie a CLI ou rode `/memory reload`.',
}

const DELEGATION_NOTES: Record<ExportTargetId, string> = {
  'claude-code':
    'Claude Code: o agente que delega ganha a ferramenta `Agent` (quando a lista `tools` não está vazia) e a lista dos subagentes no corpo. Dentro de um subagente a lista entre parênteses de `Agent(...)` é ignorada, por isso o Agentis usa `Agent` puro. A cadeia vai até 3 camadas; `claude --agent <orquestrador>` roda o orquestrador como sessão principal e soma uma camada.',
  codex:
    'Codex: o aninhamento de subagentes não está confirmado na documentação. O orquestrador recebe a lista achatada de todos os descendentes e cada subagente que delega diz quem continua depois dele. `[agents] max_depth` é suposição.',
  cursor:
    'Cursor: não há campo de delegação. O corpo do agente manda acionar cada subagente pela ferramenta `Task`. O Cursor aceita até 2 níveis (principal, subagente e subagente do subagente).',
  'gemini-cli':
    'Gemini CLI: um subagente não aciona outro. O orquestrador não vira subagente: as instruções dele ficam na seção "Sessão principal" do `GEMINI.md`. Subagentes que delegam recebem os procedimentos dos descendentes incorporados.',
}

function delegationLines(input: ReadmeInput): string[] {
  if (!input.hasDelegation) return []
  return [
    '',
    '## Delegação entre agentes',
    '',
    ...input.targets.map((target) => `- ${DELEGATION_NOTES[target.id]}`),
  ]
}

function targetTable(targets: readonly ExportTarget[]): string[] {
  return [
    '| Ferramenta | O que ela lê |',
    '| --- | --- |',
    ...targets.map((target) => `| ${target.label} | ${target.reads} |`),
  ]
}

function warningLines(warnings: readonly ExportWarning[]): string[] {
  if (warnings.length === 0) return []
  return [
    '',
    '## Avisos desta exportação',
    '',
    ...warnings.map((w) => `- ${inlineMarkdown(w.message)}`),
  ]
}

function duplicateSkillsNotes(targets: readonly ExportTarget[]): string[] {
  const hasClaude = targets.some((target) => target.id === 'claude-code')
  if (!hasClaude || targets.length < 2) return []
  return [
    '- As skills existem em `.claude/skills` (Claude Code) e em `.agents/skills` (demais ferramentas) com o mesmo conteúdo. Edite no Agentis e exporte de novo, em vez de alterar uma das cópias.',
  ]
}

export function renderReadme(input: ReadmeInput): string {
  const lines = [
    '# Agentes e skills do Agentis',
    '',
    `Workspace: ${inlineMarkdown(input.workspaceName)}`,
    '',
    `Exportado em ${input.exportedAt.slice(0, 10)} pelo ${input.appName} ${input.appVersion}.`,
    '',
    '## Como usar',
    '',
    '1. Descompacte o zip na raiz do repositório do projeto.',
    '2. Já existe `CLAUDE.md`, `AGENTS.md` ou `GEMINI.md` no projeto? Mescle à mão antes de sobrescrever: copie para o seu arquivo o trecho entre',
    `   \`${INSTRUCTIONS_BEGIN}\` e \`${INSTRUCTIONS_END}\`. Numa nova exportação, troque só esse trecho.`,
    '3. Abra a ferramenta na raiz do projeto.',
    '',
    '## Destinos exportados',
    '',
    ...targetTable(input.targets),
    '',
    '## Como cada agente acessa as skills',
    '',
    ...input.targets.map((target) => `- ${TARGET_NOTES[target.id]}`),
    ...delegationLines(input),
    '',
    '## Cuidados',
    '',
    ...duplicateSkillsNotes(input.targets),
    '- Nomes de skill e de agente são kebab-case (`a-z`, `0-9` e hífen, até 64 caracteres), iguais ao nome da pasta ou do arquivo.',
    '- Nomes de modelo são próprios de cada ferramenta; confira o campo `model` dos agentes.',
    '- Ferramentas permitidas (`tools`) só são exportadas para o Claude Code.',
    '',
    '## Editar de novo',
    '',
    `Importe \`${input.agentFilePath}\` no Agentis para continuar editando este workspace.`,
    ...warningLines(input.warnings),
  ]
  return `${lines.join('\n')}\n`
}
