import type { $ZodIssue } from 'zod/v4/core'
import { LIMITS } from '../limits'
import type { AgentFileError, AgentFileErrorCode, AgentFileErrorParams } from './errors'

type MessageBuilder = (params: AgentFileErrorParams) => string

const MESSAGES: Record<AgentFileErrorCode, MessageBuilder> = {
  'arquivo-grande': (p) =>
    `O arquivo tem ${String(p.mb)} MB; o limite é ${LIMITS.agentFileBytes / 1024 / 1024} MB.`,
  'json-invalido': (p) => `O arquivo não é um JSON válido: ${String(p.detalhe)}.`,
  'formato-desconhecido': () =>
    'Este arquivo não é um projeto do Agentis (o campo "format" deveria ser "agentis.agent").',
  'versao-invalida': () => 'O campo "version" do arquivo é inválido.',
  'versao-futura': (p) =>
    `Este arquivo foi criado por uma versão mais nova do Agentis (formato v${String(p.versao)}; este app lê até a v${String(p.atual)}). Atualize o Agentis para abri-lo.`,
  'migracao-falhou': (p) =>
    `Não foi possível atualizar o arquivo da versão ${String(p.de)} para a ${String(p.para)}: ${String(p.detalhe)}.`,
  'campo-invalido': (p) => `${String(p.caminho)}: ${String(p.problema)}.`,
  'id-duplicado': (p) => `Dois itens usam o mesmo id "${String(p.id)}".`,
  'slug-duplicado': (p) => `Dois ${String(p.tipo)} usam o slug "${String(p.slug)}".`,
  'ligacao-orfa': (p) =>
    `Uma ligação aponta para ${String(p.alvo)} que não existe (${String(p.id)}).`,
  'ligacao-duplicada': (p) =>
    `O agente "${String(p.agente)}" está ligado duas vezes à skill "${String(p.skill)}".`,
  'delegacao-orfa': (p) =>
    `Uma delegação aponta para um ${String(p.alvo)} que não existe (${String(p.id)}).`,
  'delegacao-duplicada': (p) =>
    `O agente "${String(p.de)}" já delega para "${String(p.para)}" mais de uma vez.`,
  'delegacao-propria': (p) => `O agente "${String(p.agente)}" delega para ele mesmo.`,
  'arquivo-duplicado': (p) =>
    `A skill "${String(p.skill)}" tem dois arquivos com o caminho "${String(p.caminho)}".`,
}

export function agentFileError(
  code: AgentFileErrorCode,
  params: AgentFileErrorParams = {},
): AgentFileError {
  return { code, message: MESSAGES[code](params) }
}

const FIELD_LABELS: Record<string, string> = {
  id: 'id',
  slug: 'slug',
  name: 'nome',
  description: 'descrição',
  instructions: 'instruções',
  model: 'modelo',
  tools: 'ferramentas',
  color: 'cor',
  icon: 'ícone',
  position: 'posição',
  files: 'arquivos',
  path: 'caminho',
  content: 'conteúdo',
  agentId: 'agente',
  skillId: 'skill',
  fromAgentId: 'agente de origem',
  toAgentId: 'agente de destino',
  delegations: 'delegações',
  viewport: 'tela',
  zoom: 'zoom',
  createdAt: 'criado em',
  updatedAt: 'atualizado em',
  savedAt: 'salvo em',
  agents: 'agentes',
  skills: 'skills',
  links: 'ligações',
  workspace: 'workspace',
  app: 'app',
  version: 'versão',
  format: 'formato',
  inputs: 'parâmetros',
  required: 'obrigatório',
  example: 'exemplo',
  exportOptions: 'opções de delegação',
  maxConcurrency: 'agentes ao mesmo tempo',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function valueAt(data: unknown, path: readonly PropertyKey[]): unknown {
  let current = data
  for (const key of path) {
    if (Array.isArray(current) && typeof key === 'number') current = current[key] as unknown
    else if (isRecord(current) && typeof key === 'string') current = current[key]
    else return undefined
  }
  return current
}

function itemLabel(
  kind: 'Agente' | 'Skill' | 'Ligação' | 'Delegação',
  item: unknown,
  index: number,
): string {
  const name = isRecord(item) && typeof item.name === 'string' ? item.name : null
  return name !== null && name.trim() !== '' ? `${kind} "${name}"` : `${kind} ${index + 1}`
}

function fileLabel(files: unknown, index: number): string {
  const file = Array.isArray(files) ? (files[index] as unknown) : undefined
  const path = isRecord(file) && typeof file.path === 'string' ? file.path : null
  return path !== null ? `arquivo "${path}"` : `arquivo ${index + 1}`
}

function fieldLabel(key: PropertyKey): string {
  const text = String(key)
  return FIELD_LABELS[text] ?? text
}

export function describePath(path: readonly PropertyKey[], data: unknown): string {
  const [root, ...rest] = path
  const inWorkspace = root === 'workspace' ? rest : path
  const [collection, index, ...tail] = inWorkspace
  const kinds = {
    agents: 'Agente',
    skills: 'Skill',
    links: 'Ligação',
    delegations: 'Delegação',
  } as const
  if (
    (collection === 'agents' ||
      collection === 'skills' ||
      collection === 'links' ||
      collection === 'delegations') &&
    typeof index === 'number'
  ) {
    const owner = valueAt(data, [...(root === 'workspace' ? ['workspace'] : []), collection, index])
    const label = itemLabel(kinds[collection], owner, index)
    const [first, fileIndex, ...fileTail] = tail
    if (collection === 'skills' && first === 'files' && typeof fileIndex === 'number') {
      const files = valueAt(data, [
        ...(root === 'workspace' ? ['workspace'] : []),
        'skills',
        index,
        'files',
      ])
      const parts = [label, fileLabel(files, fileIndex), ...fileTail.map(fieldLabel)]
      return parts.join(' › ')
    }
    return [label, ...tail.map(fieldLabel)].join(' › ')
  }
  return path.length === 0 ? 'Arquivo' : path.map(fieldLabel).join(' › ')
}

function problemOf(issue: $ZodIssue, data: unknown): string {
  const last = issue.path[issue.path.length - 1]
  if (valueAt(data, issue.path) === undefined) {
    return 'campo obrigatório ausente'
  }
  switch (issue.code) {
    case 'too_big':
      return issue.origin === 'string'
        ? `no máximo ${String(issue.maximum)} caracteres`
        : `no máximo ${String(issue.maximum)} itens`
    case 'too_small':
      return issue.origin === 'string' ? 'não pode ficar vazio' : 'quantidade insuficiente'
    case 'invalid_format':
      if (last === 'slug') {
        return 'use letras minúsculas, números e hífens, começando por letra'
      }
      if (last === 'path') return 'caminho inválido'
      if (last === 'createdAt' || last === 'updatedAt' || last === 'savedAt') {
        return 'data inválida'
      }
      return 'formato inválido'
    case 'invalid_type':
      return 'tipo de valor inválido'
    case 'invalid_value':
      return 'valor não permitido'
    case 'custom':
      return last === 'path' ? 'caminho inválido' : 'valor inválido'
    default:
      return 'valor inválido'
  }
}

export function describeZodIssue(issue: $ZodIssue, data: unknown): AgentFileError {
  return agentFileError('campo-invalido', {
    caminho: describePath(issue.path, data),
    problema: problemOf(issue, data),
  })
}

export function formatErrorsForDialog(
  errors: readonly AgentFileError[],
  max = 20,
): { shown: AgentFileError[]; hidden: number } {
  return { shown: errors.slice(0, max), hidden: Math.max(0, errors.length - max) }
}
