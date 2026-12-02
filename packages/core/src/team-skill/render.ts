import { LIMITS } from '../limits'
import type { WorkflowInput, Workspace } from '../types'
import { entryAgents, planTeam, type TeamAgent, type TeamPlan, type TeamSkill } from './plan'
import { renderRunPlan, runPlanOf, type RunPlan } from './runPlan'
import { byteLength, inlineMarkdown, joinBlocks, yamlFrontmatter } from './text'

export const TEAM_SKILL_LIMITS = {
  fileBytes: 100 * 1024,
  totalBytes: 400 * 1024,
} as const

export type TeamSkillFiles = Record<string, string>

export interface TeamSkillStatus {
  published: boolean
  reason: string | null
  omittedFiles: string[]
}

interface OmittedFile {
  skill: string
  path: string
  bytes: number
}

const AGENTS_DIR = 'agents'
const SKILLS_DIR = 'skills'

export function agentPath(slug: string): string {
  return `${AGENTS_DIR}/${slug}.md`
}

export function skillPath(slug: string): string {
  return `${SKILLS_DIR}/${slug}.md`
}

export function supportPath(skill: string, file: string): string {
  return `${SKILLS_DIR}/${skill}/${file}`
}

function bundleRef(skill: string, file: string): string {
  return `${skill}/${file}`
}

function summary(name: string, description: string): string {
  return description.length === 0
    ? inlineMarkdown(name)
    : `${inlineMarkdown(name)}: ${inlineMarkdown(description)}`
}

function description(plan: TeamPlan): string {
  const names = plan.agents.map((agent) => agent.name).join(', ')
  const base =
    plan.description.length > 0 ? plan.description : `Time ${plan.name} do Agentis (${names}).`
  const text = `${base} Use para trabalhar com o time ${plan.name}.`
  return text.length <= LIMITS.description ? text : `${text.slice(0, LIMITS.description - 3)}...`
}

function rosterLine(agent: TeamAgent): string {
  const role =
    agent.role === 'orchestrator'
      ? 'orquestrador'
      : agent.role === 'subagent'
        ? 'sub-agente'
        : 'agente'
  return `- \`${agent.slug}\` (${role}, \`${agentPath(agent.slug)}\`): ${summary(agent.name, agent.description)}`
}

function startSection(plan: TeamPlan): string {
  const entries = entryAgents(plan)
  const [only] = entries
  if (entries.length === 1 && only !== undefined) {
    return `## Como começar\n\nAssuma o papel de ${inlineMarkdown(only.name)}: leia \`${agentPath(only.slug)}\` e siga as instruções dele.`
  }
  return [
    '## Como começar',
    '',
    'Escolha pelo pedido do usuário qual destes agentes assume a tarefa, leia o arquivo dele e siga as instruções dele:',
    '',
    ...entries.map(
      (agent) => `- \`${agentPath(agent.slug)}\`: ${summary(agent.name, agent.description)}`,
    ),
  ].join('\n')
}

function usageArgument(input: WorkflowInput): string {
  const value = input.example.length > 0 ? input.example : `<${input.name}>`
  const argument = `--${input.name}=${value}`
  return input.required ? argument : `[${argument}]`
}

function inputLine(input: WorkflowInput): string {
  const kind = input.required ? 'obrigatório' : 'opcional'
  const text = input.description.length > 0 ? `: ${inlineMarkdown(input.description)}` : ''
  const example =
    input.example.length > 0 ? ` Exemplo: \`${input.example.replaceAll('`', "'")}\`.` : ''
  return `- \`${input.name}\` (${kind})${text}${example}`
}

function inputsSection(inputs: readonly WorkflowInput[], name: string): string {
  if (inputs.length === 0) return ''
  const usage = [`/agentis:${name}`, ...inputs.map(usageArgument)].join(' ').replaceAll('`', "'")
  return [
    '## Parâmetros',
    '',
    `Uso: \`${usage}\``,
    '',
    ...inputs.map(inputLine),
    '',
    'Antes de despachar qualquer agente, interprete os argumentos recebidos (`--nome=valor` ou texto livre) nesses parâmetros. Pergunte ao usuário só pelo parâmetro obrigatório que faltar.',
  ].join('\n')
}

function runPlanSection(plan: TeamPlan, run: RunPlan): string {
  if (!plan.hasDelegation) return ''
  return ['## Plano de execução', '', renderRunPlan(run)].join('\n')
}

function mapLine(agent: TeamAgent, plan: TeamPlan): string {
  const targets = agent.delegates.map((slug) => {
    const target = plan.agents.find((candidate) => candidate.slug === slug)
    return target === undefined || target.model.length === 0
      ? `\`${slug}\``
      : `\`${slug}\` (modelo \`${target.model}\`)`
  })
  return `- \`${agent.slug}\` → ${targets.join(', ')}`
}

function delegationSection(plan: TeamPlan, run: RunPlan, workflowId: string): string {
  if (!plan.hasDelegation) return ''
  const editors = plan.agents.filter((agent) => agent.edits).map((agent) => `\`${agent.slug}\``)
  return [
    '## Como delegar',
    '',
    'Só estas delegações são permitidas:',
    '',
    ...plan.agents
      .filter((agent) => agent.delegates.length > 0)
      .map((agent) => mapLine(agent, plan)),
    '',
    'Para acionar um agente, use a ferramenta Agent (`subagent_type: general-purpose`, e o modelo indicado no mapa, se houver). O sub-agente não vê esta conversa nem os arquivos desta skill, então o prompt leva:',
    '',
    `1. O prompt do agente, montado com UMA chamada \`get_agent_bundle\` do MCP do Agentis com \`{ workflowId: "${workflowId}", agent: "<slug>", runId: "<runId do live_start>" }\`: o campo \`prompt\` da resposta já traz o arquivo do agente, as skills dele e, com o \`runId\`, a seção "Progresso ao vivo" para ele relatar o próprio andamento. Passe \`files\` só com os arquivos de apoio que a tarefa pede. Sem o MCP do Agentis, use o texto inteiro do arquivo do agente (\`agents/<slug>.md\`), de cada skill listada nesse arquivo e dos arquivos de apoio que a tarefa pedir.`,
    'Se o workflow tem parâmetros, passe os valores desta execução em `vars` no `get_agent_bundle` (ex.: `vars: { pr: "123" }`): cada `{{nome}}` do prompt é trocado pelo valor. Confira `missingInputs` e `unresolvedVars` na resposta antes de despachar.',
    '2. A tarefa completa: objetivo, arquivos, decisões já tomadas e formato da resposta.',
    '3. O pedido explícito de progresso, sempre, mesmo que o prompt do agente já traga a seção "Progresso ao vivo": "Antes de começar, conte quantos arquivos ou itens vai mexer. Depois de CADA arquivo ou item que ler, revisar ou alterar, chame `live_report` com `runId: "<runId>"`, `agent: "<slug>"`, `status: "working"`, o `progress` (feitos ÷ total × 100) e a `task` dizendo onde está (ex.: "Revisando 21 de 52: src/app.ts"). O progresso só sobe; `done` só no fim."',
    '4. Se o sub-agente precisa rodar scripts de uma skill, chame antes `create_skill_download` com `{ workflowId, agent: "<slug>" }`, rode o `command` devolvido (troque o diretório pelo que quiser) e passe ao sub-agente o caminho onde os arquivos ficaram. Não peça para ele regravar scripts com Write.',
    '',
    'Sub-agente não aciona outro agente. Se a resposta dele trouxer uma seção "Pedido para <slug>" e esse destino estiver no mapa dele, você aciona o destino em nome dele e devolve o resultado a quem pediu. Pedido fora do mapa: recuse e diga por quê.',
    `Rode juntos os agentes da mesma etapa, no máximo ${run.maxConcurrency} ao mesmo tempo. Os que editam arquivos (${editors.length === 0 ? 'nenhum' : editors.join(', ')}) continuam rodando um de cada vez.`,
    'Não faça você mesmo o trabalho que o mapa dá a outro agente. Ao terminar, responda ao usuário com o resultado consolidado.',
  ].join('\n')
}

function liveSection(workflowId: string): string {
  return [
    '## Painel ao vivo',
    '',
    'O usuário acompanha este time em tempo real na página Ao vivo do Agentis. Se as ferramentas `live_start`, `live_report`, `live_report_batch` e `live_finish` do MCP do Agentis estiverem disponíveis, use-as; se não estiverem ou falharem, siga o trabalho sem elas.',
    '',
    `1. Antes de começar, chame \`live_start\` com \`workflowId: "${workflowId}"\`, um \`title\` curto e o \`goal\` (o pedido do usuário em uma frase). Guarde o \`runId\`.`,
    '2. Você relata por TODOS os sub-agentes que dispara o início e o fim deles; o andamento no meio vem deles mesmos. Sempre que um agente assumir, mudar de etapa ou terminar uma parte, chame `live_report` com o `runId`, o `agent` (slug da lista acima), o `status` (`working`, `waiting`, `done` ou `failed`), a `task` (o que ele faz agora, em uma frase) e o `progress` de 0 a 100. Ao delegar, relate o agente acionado como `working` antes de acioná-lo.',
    '   - Progresso aos poucos: o usuário quer ver a barra andar. Nunca leve um agente de perto de 0 direto a `done`. Ao montar o prompt de cada sub-agente, passe o `runId` ao `get_agent_bundle`: o prompt dele já vem com a seção "Progresso ao vivo", e ele mesmo relata o próprio `progress` depois de cada arquivo ou item que mexer (item 3 de "Como delegar"). Se ele não tiver o MCP do Agentis, peça que liste as partes do trabalho na resposta e relate você o progresso de cada parte concluída.',
    '   - Seu próprio trabalho também: conte o total (arquivos, etapas, itens) no começo e relate `progress` proporcional depois de cada um que concluir, com a `task` dizendo onde está (ex.: "Revisando 20 de 52 arquivos").',
    '   - Mesmo sub-agente despachado mais de uma vez em paralelo (ex.: dois juízes): relate cada cópia extra como `<slug>#2`, `<slug>#3`… (ex.: `{"agent":"juiz-de-achados#2","status":"working","task":"Julga os achados de segurança","progress":10}`) e feche cada uma com `done` e `metrics`. Partes em sequência do mesmo agente continuam no próprio slug.',
    '   - Uma rodada (vários agentes começando ou terminando juntos): uma chamada só de `live_report_batch` com `reports: [{ agent, status, task, progress }]`.',
    '   - Ao fechar cada agente (`done` ou `failed`), mande `metrics` quando souber: `durationMs`, `tokensIn`, `tokensOut` e `toolCalls`.',
    '   - Trabalho de um agente dividido em partes: relate as partes no slug dele, com `progress` proporcional (parte 1 de 2 = 50) e `done` só depois da última. Nunca invente slugs como `agente-1`.',
    '   - `note` é só um comentário seu no diário e não muda nenhum agente na página. Use para resumir uma etapa, nunca no lugar do relato dos agentes.',
    '3. No fim, chame `live_finish` com o `runId`, o `status` (`done`, `failed` ou `cancelled`) e um `summary` de uma ou duas frases. `get_run_report` com o `runId` devolve os números da execução (duração por agente e por etapa, espera e caminho crítico).',
    '',
    'Escreva tudo em português, curto e sem dados sensíveis (senhas, tokens, dados pessoais).',
  ].join('\n')
}

export function liveProgressSection(slug: string, runId: string): string {
  return [
    '## Progresso ao vivo',
    '',
    `O usuário acompanha o seu trabalho na página Ao vivo do Agentis. Se a ferramenta \`live_report\` do MCP do Agentis estiver disponível, relate o seu progresso com \`runId: "${runId}"\` e \`agent: "${slug}"\`. Se ela não estiver disponível ou falhar, siga o trabalho sem ela e termine a resposta com a lista das partes que fez.`,
    '',
    '1. Antes de começar, conte o tamanho do trabalho (quantos arquivos, itens ou passos) e relate `status: "working"`, `progress` baixo e a `task` com o plano (ex.: "Revisando 52 arquivos").',
    '2. Depois de CADA arquivo ou item que ler, revisar ou alterar, relate de novo: `progress` = feitos ÷ total × 100 e a `task` dizendo onde está (ex.: "Revisando 21 de 52: src/app.ts", `progress: 40`). O progresso só sobe; se descobrir mais trabalho, ajuste o total sem baixar a porcentagem.',
    '3. Nunca pule de perto de 0 direto para o fim: o usuário quer ver a barra andar aos poucos.',
    '4. Ao terminar, relate `status: "done"` (ou `failed`) com `metrics` quando souber (`durationMs`, `tokensIn`, `tokensOut`, `toolCalls`).',
  ].join('\n')
}

function kilobytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function omittedSection(omitted: readonly OmittedFile[], workflowId: string): string {
  if (omitted.length === 0) return ''
  return [
    '## Arquivos fora do pacote',
    '',
    'Estes arquivos de apoio passam do limite de tamanho da skill e não vieram junto:',
    '',
    ...omitted.map(
      (file) => `- \`${bundleRef(file.skill, file.path)}\` (${kilobytes(file.bytes)})`,
    ),
    '',
    `Quando a tarefa pedir um deles, busque pelo MCP do Agentis: \`get_agent_bundle\` com \`{ workflowId: "${workflowId}", agent: "<slug>", files: ["<skill>/<arquivo>"] }\` ou \`get_skill\` da skill dele.`,
  ].join('\n')
}

function skillDocument(
  plan: TeamPlan,
  run: RunPlan,
  name: string,
  workflowId: string,
  omitted: readonly OmittedFile[],
): string {
  const body = joinBlocks(
    `# ${inlineMarkdown(plan.name)}`,
    plan.description.length > 0 ? inlineMarkdown(plan.description) : '',
    'Este é um time de agentes do Agentis. Os arquivos citados abaixo fazem parte desta skill, ao lado deste `SKILL.md`.',
    ['## Agentes', '', ...plan.agents.map(rosterLine)].join('\n'),
    inputsSection(run.inputs, name),
    startSection(plan),
    runPlanSection(plan, run),
    delegationSection(plan, run, workflowId),
    omittedSection(omitted, workflowId),
    liveSection(workflowId),
  )
  return yamlFrontmatter(
    [
      ['name', name],
      ['description', description(plan)],
    ],
    body,
  )
}

export function skillsOfTeamAgent(agent: TeamAgent, plan: TeamPlan): TeamSkill[] {
  return agent.skills.flatMap((slug) => plan.skills.find((skill) => skill.slug === slug) ?? [])
}

function agentSkillsSection(
  agent: TeamAgent,
  plan: TeamPlan,
  omitted: ReadonlySet<string>,
): string {
  const skills = skillsOfTeamAgent(agent, plan)
  if (skills.length === 0) return ''
  const fileLabel = (skill: TeamSkill, path: string): string =>
    omitted.has(bundleRef(skill.slug, path))
      ? `\`${supportPath(skill.slug, path)}\` (fora do pacote)`
      : `\`${supportPath(skill.slug, path)}\``
  return [
    '## Skills deste agente',
    '',
    'Leia cada uma antes de aplicá-la e não use outras:',
    '',
    ...skills.map((skill) => {
      const files =
        skill.files.length === 0
          ? ''
          : ` Arquivos de apoio: ${skill.files.map((file) => fileLabel(skill, file.path)).join(', ')}.`
      return `- \`${skillPath(skill.slug)}\`: ${summary(skill.name, skill.description)}.${files}`
    }),
  ].join('\n')
}

function agentDelegatesSection(agent: TeamAgent, plan: TeamPlan): string {
  if (agent.delegates.length === 0) return ''
  return [
    '## Pode pedir trabalho a',
    '',
    ...agent.delegates.map((slug) => {
      const target = plan.agents.find((candidate) => candidate.slug === slug)
      return `- \`${slug}\`: ${target === undefined ? slug : summary(target.name, target.description)}`
    }),
    '',
    'Se você foi acionado como sub-agente e precisa de um deles, termine a resposta com uma seção "Pedido para <slug>" com a tarefa completa. Quem coordena o time aciona o agente e devolve o resultado.',
  ].join('\n')
}

export function agentDocument(
  agent: TeamAgent,
  plan: TeamPlan,
  omitted: ReadonlySet<string> = new Set(),
): string {
  return joinBlocks(
    `# ${inlineMarkdown(agent.name)}`,
    agent.description.length > 0 ? inlineMarkdown(agent.description) : '',
    agent.instructions,
    agentSkillsSection(agent, plan, omitted),
    agentDelegatesSection(agent, plan),
  )
}

export function skillBody(skill: TeamSkill): string {
  return joinBlocks(
    `# ${inlineMarkdown(skill.name)}`,
    skill.description.length > 0 ? inlineMarkdown(skill.description) : '',
    skill.instructions,
  )
}

interface Package {
  files: TeamSkillFiles
  omitted: OmittedFile[]
}

function supportCandidates(plan: TeamPlan): OmittedFile[] {
  return plan.skills.flatMap((skill) =>
    skill.files
      .filter((file) => file.content.length > 0)
      .map((file) => ({ skill: skill.slug, path: file.path, bytes: byteLength(file.content) })),
  )
}

function renderPackage(
  plan: TeamPlan,
  run: RunPlan,
  name: string,
  workflowId: string,
  omitted: readonly OmittedFile[],
): TeamSkillFiles {
  const omittedRefs = new Set(omitted.map((file) => bundleRef(file.skill, file.path)))
  const files: TeamSkillFiles = {
    'SKILL.md': skillDocument(plan, run, name, workflowId, omitted),
  }
  for (const agent of plan.agents) {
    files[agentPath(agent.slug)] = agentDocument(agent, plan, omittedRefs)
  }
  for (const skill of plan.skills) {
    files[skillPath(skill.slug)] = skillBody(skill)
    for (const file of skill.files) {
      if (file.content.length === 0 || omittedRefs.has(bundleRef(skill.slug, file.path))) continue
      files[supportPath(skill.slug, file.path)] = file.content
    }
  }
  return files
}

function packTeamSkill(workspace: Workspace, name: string): Package | null {
  const plan = planTeam(workspace)
  if (plan.agents.length === 0) return null
  const run = runPlanOf(workspace)
  const candidates = supportCandidates(plan).sort((a, b) => b.bytes - a.bytes)
  const omitted = candidates.filter((file) => file.bytes > TEAM_SKILL_LIMITS.fileBytes)
  const kept = candidates.filter((file) => file.bytes <= TEAM_SKILL_LIMITS.fileBytes)
  for (;;) {
    const files = renderPackage(plan, run, name, workspace.id, omitted)
    const next = kept.shift()
    if (fitsTeamSkillLimits(files) || next === undefined) return { files, omitted }
    omitted.push(next)
  }
}

export function teamSkillFiles(workspace: Workspace, name: string): TeamSkillFiles | null {
  return packTeamSkill(workspace, name)?.files ?? null
}

export function teamSkillStatus(workspace: Workspace, name: string): TeamSkillStatus {
  const pack = packTeamSkill(workspace, name)
  if (pack === null) {
    return { published: false, reason: 'O workflow não tem agentes.', omittedFiles: [] }
  }
  const omittedFiles = pack.omitted.map((file) => bundleRef(file.skill, file.path))
  if (!fitsTeamSkillLimits(pack.files)) {
    return {
      published: false,
      reason: `Mesmo sem os arquivos de apoio, os textos dos agentes e das skills passam do limite da skill (${kilobytes(TEAM_SKILL_LIMITS.fileBytes)} por arquivo e ${kilobytes(TEAM_SKILL_LIMITS.totalBytes)} no total).`,
      omittedFiles,
    }
  }
  return { published: true, reason: null, omittedFiles }
}

export function fitsTeamSkillLimits(files: TeamSkillFiles): boolean {
  let total = 0
  for (const content of Object.values(files)) {
    const bytes = byteLength(content)
    if (bytes > TEAM_SKILL_LIMITS.fileBytes) return false
    total += bytes
  }
  return total <= TEAM_SKILL_LIMITS.totalBytes
}
