import { LIMITS, RUNTIME_COMMAND } from '@agentis/runtime'
import type { ExportOptions, ExportTargetId } from '../../types'
import { coverageFor } from '../team/coverage'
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
  options: ExportOptions
  roots: readonly string[]
  hasRuntime: boolean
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

function targetTable(targets: readonly ExportTarget[]): string[] {
  return [
    '| Ferramenta | O que ela lê |',
    '| --- | --- |',
    ...targets.map((target) => `| ${target.label} | ${target.reads} |`),
  ]
}

function startSection(input: ReadmeInput): string[] {
  const root = input.roots[0] ?? '<raiz>'
  const ids = input.targets.map((target) => target.id)
  const lines = [
    '',
    '## Como começar',
    '',
    'Requisitos: Node 18+, git e, por ferramenta, claude 2.1.332 ou mais novo e codex 0.172.0 ou mais novo.',
    '',
    `1. \`${RUNTIME_COMMAND} doctor\`.`,
  ]
  if (ids.includes('claude-code')) {
    lines.push(
      `2. Claude Code: \`${RUNTIME_COMMAND} iniciar ${root}\`, que já liga ganchos e MCP sem instalar nada. Ou \`${RUNTIME_COMMAND} instalar --ferramenta claude\` e depois \`claude --agent ${root}\` ou \`/agentis-${root}\`.`,
    )
  }
  if (ids.includes('codex')) {
    lines.push(
      `3. Codex: confie no projeto. Rode \`${RUNTIME_COMMAND} instalar --ferramenta codex\` num terminal e, no Codex, \`/hooks\` para aprovar os ganchos (sem isso, o Codex roda sem bloqueio). Depois \`${RUNTIME_COMMAND} iniciar ${root} --ferramenta codex\` ou \`$agentis-${root}\`.`,
    )
  }
  if (ids.includes('cursor') || ids.includes('gemini-cli')) {
    lines.push(
      `4. Cursor e Gemini CLI: \`instalar\` e "use a skill agentis-${root}". Nesses dois, o quadro é por protocolo.`,
    )
  }
  return lines
}

function delegationSection(input: ReadmeInput): string[] {
  if (!input.hasDelegation) return []
  const sessions = input.options.delegationMode === 'sessions'
  return [
    '',
    '## Como funciona a delegação',
    '',
    sessions
      ? `Modo sessões novas: cada delegação abre uma sessão sem interface pela CLI da ferramenta (\`${RUNTIME_COMMAND} delegar iniciar | esperar | resultado | cancelar\`), em segundo plano, e a sessão filha pode delegar de novo. Vale para Claude Code e Codex.`
      : `Modo despacho central: a raiz é a sessão principal e todos os outros agentes são sub-agentes de nível 1. Quem precisa de outro agente termina a resposta com um bloco \`agentis-delegar\`; a sessão principal registra o despacho no runtime, que conta profundidade, repetições e despachos.`,
    '',
    'A continuação de um sub-agente começa sem a memória da conversa anterior; só o `retomar` e os resultados vão.',
  ]
}

function coverageSection(input: ReadmeInput): string[] {
  const ids = input.targets.map((target) => target.id)
  const rows = coverageFor(ids)
  return [
    '',
    '## O que é automático em cada ferramenta',
    '',
    '- Onde há gancho, a edição é bloqueada antes de sobrescrever mudança de outro.',
    '- Edição por comando de shell é detectada depois e acusada no quadro.',
    '- O resto depende de o agente seguir o protocolo.',
    '',
    `| Garantia | ${input.targets.map((target) => target.label).join(' | ')} |`,
    `| --- | ${input.targets.map(() => '---').join(' | ')} |`,
    ...rows.map(
      (row) => `| ${row.label} | ${row.cells.map(({ cell }) => cell.note).join(' | ')} |`,
    ),
  ]
}

function limitsSection(input: ReadmeInput): string[] {
  return [
    '',
    '## Limites e onde mudar',
    '',
    `Profundidade ${input.options.maxDepth}, cada agente até ${LIMITS.stackRepetitions} vezes na mesma cadeia e ${LIMITS.dispatchesPerTree.default} despachos por tarefa. Os valores ficam em \`.agentis/agentis.json\` (\`limites\`) e a profundidade e o modo, no diálogo de exportação do Agentis.`,
  ]
}

function permissionsSection(input: ReadmeInput): string[] {
  const lines = [
    '',
    '## Permissões',
    '',
    `\`instalar\` e \`iniciar\` concedem só o necessário: as ferramentas do quadro (\`mcp__agentis-bus__*\`) e \`Bash(${RUNTIME_COMMAND}*)\`, com \`deny\` para as áreas protegidas do runtime. Nunca são geradas permissões irrestritas, \`--dangerously-*\`, \`--yolo\` nem \`bypassPermissions\`.`,
  ]
  if (input.options.allowedCommands.length > 0) {
    lines.push(
      '',
      `Ampliação explícita: comandos liberados nas sessões novas do Claude: ${input.options.allowedCommands.map((cmd) => `\`${cmd}\``).join(', ')}. Cada um libera \`Bash(<comando>*)\`; revise antes de usar.`,
    )
  }
  if (input.options.codexSandboxNetwork) {
    lines.push(
      '',
      'Ampliação explícita: rede no sandbox do Codex (`network_access=true`). Libera a rede para os comandos das sessões Codex abertas pelo Agentis (o Codex em si não precisa dela para abrir outra sessão).',
    )
  }
  return lines
}

function safetySection(): string[] {
  return [
    '',
    '## Segurança e dados',
    '',
    '- `bus/`, `run/`, `logs/`, `tarefas/` e `backup/` ficam fora do git (`.agentis/.gitignore`).',
    '- Logs ficam por 7 dias, com segredos redigidos; podem conter trechos do projeto e dado pessoal.',
    `- Para apagar: \`${RUNTIME_COMMAND} doctor --limpar\`.`,
    '- POSIX: pastas 0700 e arquivos 0600. Windows: herda a ACL do perfil.',
    '- Ganchos e variáveis são guardrail: um agente com shell livre contorna. A fronteira é a permissão da ferramenta.',
    '',
    '## Windows',
    '',
    'Quadro e despacho central funcionam. Sessões novas só com CLI `.exe` ou com o atalho `.cmd` resolvido para o `.js`; senão, código 6 com "use WSL, Git Bash ou o despacho central". Ganchos do Claude no Windows: não verificados.',
    '',
    '## Desinstalar',
    '',
    `\`${RUNTIME_COMMAND} desinstalar\`.`,
  ]
}

function runtimeSections(input: ReadmeInput): string[] {
  return [
    ...startSection(input),
    ...delegationSection(input),
    ...coverageSection(input),
    ...limitsSection(input),
    ...permissionsSection(input),
    ...safetySection(),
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
    '1. Descompacte o zip e mova o conteúdo da pasta dele para a raiz do repositório do projeto, incluindo as pastas ocultas (`.agentis`, `.claude`, `.agents`...; no Finder, `Cmd + Shift + .` mostra essas pastas).',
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
    ...(input.hasRuntime ? runtimeSections(input) : []),
    ...warningLines(input.warnings),
  ]
  return `${lines.join('\n')}\n`
}
