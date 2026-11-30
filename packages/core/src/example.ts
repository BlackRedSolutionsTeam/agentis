import type { AgentColor, AgentIcon, Position, Workspace } from './types'
import { organizeLayout } from './layout/layout'
import {
  addAgent,
  addSkill,
  addSkillFile,
  connect,
  delegate,
  moveNodes,
  type Added,
} from './workspaceOps'
import type { Result } from './result'

interface ExampleSkill {
  key: string
  name: string
  description: string
  instructions: string
  position: Position
  files?: { path: string; content: string }[]
}

interface ExampleAgent {
  name: string
  description: string
  instructions: string
  color: AgentColor
  icon: AgentIcon
  model: string
  position: Position
  skills: string[]
  delegatesTo?: string[]
}

const SKILLS: ExampleSkill[] = [
  {
    key: 'pr',
    name: 'Revisão de PR',
    description: 'Use ao revisar um pull request: leia o diff, aponte riscos e sugira ajustes.',
    instructions:
      '# Revisão de PR\n\n1. Leia o diff inteiro antes de comentar.\n2. Separe o que bloqueia do que é sugestão.\n3. Aponte o arquivo e a linha de cada comentário.\n4. Termine com um resumo de uma frase.\n',
    position: { x: 480, y: 0 },
    files: [
      {
        path: 'references/checklist.md',
        content:
          '# Checklist\n\n- [ ] Testes cobrem o comportamento novo\n- [ ] Nenhum segredo no diff\n- [ ] Nomes claros\n',
      },
    ],
  },
  {
    key: 'static',
    name: 'Análise estática',
    description: 'Use para rodar lint e typecheck e interpretar a saída.',
    instructions:
      '# Análise estática\n\nRode o lint e o typecheck do projeto, agrupe os erros por arquivo e explique a causa de cada grupo.\n',
    position: { x: 480, y: 96 },
  },
  {
    key: 'commit',
    name: 'Convenções de commit',
    description: 'Use ao escrever mensagens de commit no padrão Conventional Commits.',
    instructions:
      '# Convenções de commit\n\nUse `tipo(escopo): resumo` no imperativo, com até 72 caracteres. Explique o porquê no corpo.\n',
    position: { x: 480, y: 192 },
  },
  {
    key: 'tests',
    name: 'Geração de testes',
    description: 'Use para criar testes de unidade a partir de uma função ou módulo.',
    instructions:
      '# Geração de testes\n\nEscreva um teste por comportamento, no formato preparar, agir e verificar. Não use mocks do que você controla.\n',
    position: { x: 480, y: 288 },
  },
  {
    key: 'coverage',
    name: 'Cobertura de testes',
    description: 'Use para achar o que ficou sem teste e priorizar o que cobrir primeiro.',
    instructions:
      '# Cobertura de testes\n\nRode a cobertura, liste os arquivos com menos de 70% e proponha os três testes de maior valor.\n',
    position: { x: 480, y: 384 },
  },
  {
    key: 'docs',
    name: 'Documentação de API',
    description: 'Use para documentar rotas, parâmetros e exemplos de resposta.',
    instructions:
      '# Documentação de API\n\nPara cada rota, descreva método, caminho, parâmetros, corpo, respostas e erros, com um exemplo.\n',
    position: { x: 480, y: 480 },
  },
]

const AGENTS: ExampleAgent[] = [
  {
    name: 'Coordenador',
    description: 'Use para tocar uma entrega inteira: divide o trabalho e aciona o time certo.',
    instructions:
      'Você coordena o time. Divida o pedido em partes, acione cada subagente pelo nome com tudo o que ele precisa saber e junte as respostas num resumo único.',
    color: 'purple',
    icon: 'compass',
    model: 'inherit',
    position: { x: 0, y: 0 },
    skills: [],
    delegatesTo: ['Revisor de Código', 'Redator Técnico'],
  },
  {
    name: 'Revisor de Código',
    description: 'Use quando houver código novo para revisar antes do merge.',
    instructions:
      'Você é um revisor de código criterioso e gentil. Foque em correção, legibilidade e riscos. Prefira perguntas a ordens.',
    color: 'cyan',
    icon: 'shield-check',
    model: 'inherit',
    position: { x: 0, y: 48 },
    skills: ['pr', 'static', 'commit'],
    delegatesTo: ['Analista de Testes'],
  },
  {
    name: 'Analista de Testes',
    description: 'Use para criar e melhorar testes automatizados.',
    instructions:
      'Você garante que o comportamento do sistema esteja provado por testes rápidos e confiáveis.',
    color: 'green',
    icon: 'bug',
    model: '',
    position: { x: 0, y: 252 },
    skills: ['tests', 'coverage', 'pr'],
  },
  {
    name: 'Redator Técnico',
    description: 'Use para escrever documentação clara para quem vai usar o sistema.',
    instructions: 'Você escreve documentação curta, exata e com exemplos que funcionam.',
    color: 'pink',
    icon: 'pen-tool',
    model: '',
    position: { x: 0, y: 432 },
    skills: ['docs', 'commit'],
  },
]

function unwrap<T>(result: Result<Added<T>, { message: string }>): Added<T> {
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

export function withExampleContent(base: Workspace): Workspace {
  let ws: Workspace = { ...base, agents: [], skills: [], links: [], delegations: [] }
  const skillIds = new Map<string, string>()
  const agentIds = new Map<string, string>()
  for (const skill of SKILLS) {
    const added = unwrap(
      addSkill(ws, {
        name: skill.name,
        description: skill.description,
        instructions: skill.instructions,
        position: skill.position,
      }),
    )
    ws = added.workspace
    skillIds.set(skill.key, added.item.id)
    for (const file of skill.files ?? []) {
      ws = unwrap(addSkillFile(ws, added.item.id, file)).workspace
    }
  }
  for (const agent of AGENTS) {
    const added = unwrap(
      addAgent(ws, {
        name: agent.name,
        description: agent.description,
        instructions: agent.instructions,
        color: agent.color,
        icon: agent.icon,
        model: agent.model,
        position: agent.position,
      }),
    )
    ws = added.workspace
    agentIds.set(agent.name, added.item.id)
    for (const key of agent.skills) {
      const skillId = skillIds.get(key)
      if (skillId !== undefined) ws = unwrap(connect(ws, added.item.id, skillId)).workspace
    }
  }
  for (const agent of AGENTS) {
    const fromId = agentIds.get(agent.name)
    for (const targetName of agent.delegatesTo ?? []) {
      const toId = agentIds.get(targetName)
      if (fromId !== undefined && toId !== undefined)
        ws = unwrap(delegate(ws, fromId, toId)).workspace
    }
  }
  return moveNodes(ws, organizeLayout(ws))
}
