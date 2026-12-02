export type NewsKind = 'novo' | 'melhoria' | 'correcao'

export interface NewsItem {
  id: string
  date: string
  kind: NewsKind
  title: string
  summary: string
  body: readonly string[]
}

export const NEWS_KIND_LABEL: Record<NewsKind, string> = {
  novo: 'Novo',
  melhoria: 'Melhoria',
  correcao: 'Correção',
}

export const NEWS: readonly NewsItem[] = [
  {
    id: 'sala-ao-vivo',
    date: '2026-12-02',
    kind: 'novo',
    title: 'Ao vivo: veja seus agentes trabalhando',
    summary:
      'Uma página nova mostra em tempo real o que a IA está fazendo com o seu time: quais agentes acionou, a tarefa de cada um e o progresso.',
    body: [
      'Quando a IA roda um time do Agentis (por exemplo /agentis:meu-time no Claude Code), ela abre uma sala na página Ao vivo e narra o trabalho: cada agente acionado acende no mapa do time, as delegações ganham energia, os cards mostram a tarefa e o progresso de cada um e o diário registra cada passo.',
      'No fim aparece o resumo da execução. Quer ver antes de ligar a sua IA? Abra Ao vivo no menu e clique em "Ver uma simulação".',
    ],
  },
  {
    id: 'inicio-e-menu-unico',
    date: '2026-12-02',
    kind: 'melhoria',
    title: 'Início com novidades e menu único',
    summary:
      'O painel agora abre no Início, com as novidades da semana e seus workflows logo abaixo. Os projetos foram para o menu lateral.',
    body: [
      'O painel agora abre no Início: no topo ficam as novidades mais recentes do Agentis e, logo abaixo, seus workflows agrupados por projeto.',
      'A barra lateral virou um menu só. Início, Novidades, Comunidade, Conectar IA e Conta ficam no topo e, abaixo, a seção Projetos com a contagem de cada um, "Sem projeto" e "Novo projeto". Arrastar workflows para um projeto continua funcionando direto no menu.',
    ],
  },
  {
    id: 'comunidade',
    date: '2026-12-02',
    kind: 'novo',
    title: 'Comunidade: compartilhe e copie times',
    summary:
      'Publique um workflow para outras pessoas e copie times prontos da comunidade para a sua conta.',
    body: [
      'Pelo menu de um workflow, "Compartilhar" publica o time na Comunidade, com nome e descrição.',
      'Na aba Comunidade você encontra os times publicados e copia qualquer um para a sua conta. A cópia é só leitura e recebe as atualizações do original enquanto ele estiver compartilhado. "Desvincular para editar" a transforma num workflow comum.',
    ],
  },
  {
    id: 'workflows-como-skills',
    date: '2026-12-02',
    kind: 'novo',
    title: 'Workflows viram skills no MCP',
    summary:
      'Todo workflow com pelo menos um agente aparece como skill no Claude Code, chamado por /agentis:<nome>.',
    body: [
      'Conectado pelo servidor MCP, cada workflow com pelo menos um agente é oferecido como skill. No Claude Code basta digitar /agentis:<nome-do-workflow> para rodar o time.',
      'A exportação em zip e a importação de arquivos .agent saíram: o MCP passou a ser o caminho para levar o time até a IA.',
    ],
  },
  {
    id: 'documentacao-publica',
    date: '2026-12-02',
    kind: 'novo',
    title: 'Site e documentação pública',
    summary:
      'Landing e documentação em agentis.blackred.com.br/docs, com guias do canvas, projetos, skills, MCP e API.',
    body: [
      'O Agentis ganhou site próprio em agentis.blackred.com.br. Em /docs estão os guias de conceitos, canvas, projetos, skills, comunidade, MCP, API e limites.',
    ],
  },
  {
    id: 'projetos',
    date: '2026-12-01',
    kind: 'novo',
    title: 'Projetos para separar os workflows',
    summary: 'Agrupe workflows por cliente, tema ou time. Mova pelo menu, arrastando ou em lote.',
    body: [
      'Projetos agrupam workflows. Cada projeto tem nome, cor e ordem manual, e um workflow fica em no máximo um projeto.',
      'Mova workflows pelo menu do card, arrastando para o projeto, pelo atalho M ou selecionando vários de uma vez. Excluir um projeto nunca exclui os workflows: eles vão para "Sem projeto".',
    ],
  },
  {
    id: 'biblioteca-de-skills',
    date: '2026-12-01',
    kind: 'novo',
    title: 'Biblioteca de skills',
    summary: 'As skills do workflow ficam numa biblioteca e aparecem como chips no card do agente.',
    body: [
      'A biblioteca fica à esquerda do canvas, com busca. Aperte S (ou o + da biblioteca) para criar uma skill.',
      'No card do agente, os chips mostram as skills ligadas: clicar abre a skill e o x tira o acesso.',
    ],
  },
  {
    id: 'etapas-na-delegacao',
    date: '2026-12-01',
    kind: 'melhoria',
    title: 'Etapas na delegação',
    summary: 'Defina a ordem em que um agente chama os seus sub-agentes.',
    body: [
      'Cada delegação pode ter uma etapa de 1 a 20. A etapa 1 roda primeiro, os da mesma etapa podem rodar juntos e a seguinte espera a anterior.',
      'Defina em "Ordem dos sub-agentes", no painel do agente, a partir de 2 sub-agentes.',
    ],
  },
]

const DAY_MS = 86_400_000

function dayOf(date: string): number {
  return Date.parse(`${date}T00:00:00Z`)
}

export function sortedNews(items: readonly NewsItem[] = NEWS): NewsItem[] {
  return [...items].sort((a, b) => dayOf(b.date) - dayOf(a.date))
}

export function latestNews(count: number, items: readonly NewsItem[] = NEWS): NewsItem[] {
  return sortedNews(items).slice(0, count)
}

export function isThisWeek(item: NewsItem, now: number): boolean {
  return now - dayOf(item.date) < 7 * DAY_MS
}

const DATE_FORMAT = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

export function formatNewsDate(date: string): string {
  return DATE_FORMAT.format(new Date(dayOf(date)))
}

export function newsPath(id?: string): string {
  return id === undefined ? '/app/novidades' : `/app/novidades#${id}`
}
