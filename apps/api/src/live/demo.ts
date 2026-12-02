import type { LiveFinish, LiveReport, LiveTeam } from '@agentis/core'
import type { LiveRun } from '@agentis/core/contract'
import type { LiveHub } from './hub'

type DemoStep = { at: number; report: LiveReport } | { at: number; finish: LiveFinish }

export const DEMO_TEAM: LiveTeam = {
  agents: [
    {
      key: 'maestro',
      name: 'Maestro',
      color: 'cyan',
      icon: 'compass',
      role: 'orchestrator',
      position: { x: 0, y: 330 },
    },
    {
      key: 'pesquisa',
      name: 'Pesquisa',
      color: 'blue',
      icon: 'search',
      role: 'subagent',
      position: { x: 480, y: 0 },
    },
    {
      key: 'redacao',
      name: 'Redação',
      color: 'pink',
      icon: 'pen-tool',
      role: 'subagent',
      position: { x: 480, y: 220 },
    },
    {
      key: 'dev',
      name: 'Dev Front',
      color: 'green',
      icon: 'code',
      role: 'subagent',
      position: { x: 480, y: 440 },
    },
    {
      key: 'revisor',
      name: 'Revisor',
      color: 'yellow',
      icon: 'shield-check',
      role: 'subagent',
      position: { x: 960, y: 660 },
    },
  ],
  edges: [
    { from: 'maestro', to: 'pesquisa' },
    { from: 'maestro', to: 'redacao' },
    { from: 'maestro', to: 'dev' },
    { from: 'maestro', to: 'revisor' },
  ],
}

export const DEMO_STEPS: readonly DemoStep[] = [
  {
    at: 900,
    report: {
      agent: 'maestro',
      status: 'working',
      task: 'Lendo o pedido e dividindo o trabalho em quatro frentes',
      progress: 10,
    },
  },
  {
    at: 2600,
    report: { note: 'Plano pronto: pesquisa e texto em paralelo, depois código e revisão.' },
  },
  {
    at: 3600,
    report: {
      agent: 'pesquisa',
      status: 'working',
      task: 'Comparando cinco landing pages de produtos de IA',
      progress: 15,
    },
  },
  {
    at: 4300,
    report: {
      agent: 'redacao',
      status: 'working',
      task: 'Rascunhando o título e a proposta de valor',
      progress: 10,
    },
  },
  {
    at: 6200,
    report: { agent: 'pesquisa', progress: 55, task: 'Anotando padrões de prova social' },
  },
  {
    at: 7600,
    report: { agent: 'redacao', progress: 45, task: 'Escrevendo as três seções de benefícios' },
  },
  { at: 8800, report: { agent: 'maestro', progress: 35, task: 'Acompanhando pesquisa e texto' } },
  {
    at: 10_400,
    report: {
      agent: 'pesquisa',
      status: 'done',
      task: 'Entregou 6 padrões e 3 referências de layout',
    },
  },
  {
    at: 11_600,
    report: {
      agent: 'dev',
      status: 'working',
      task: 'Montando o hero com o gradiente e o botão principal',
      progress: 10,
    },
  },
  {
    at: 13_200,
    report: { agent: 'redacao', progress: 80, task: 'Ajustando o tom para o público técnico' },
  },
  {
    at: 14_800,
    report: { agent: 'dev', progress: 40, task: 'Criando a grade de benefícios responsiva' },
  },
  {
    at: 16_200,
    report: { agent: 'redacao', status: 'done', task: 'Texto final aprovado pelo Maestro' },
  },
  {
    at: 17_400,
    report: { agent: 'maestro', progress: 60, task: 'Passando o texto final para o Dev Front' },
  },
  {
    at: 18_800,
    report: { agent: 'dev', progress: 72, task: 'Encaixando o texto e as animações de entrada' },
  },
  {
    at: 20_600,
    report: {
      agent: 'dev',
      status: 'waiting',
      task: 'Aguardando a revisão antes de publicar',
      progress: 90,
    },
  },
  {
    at: 21_600,
    report: {
      agent: 'revisor',
      status: 'working',
      task: 'Conferindo contraste e versão mobile',
      progress: 20,
    },
  },
  {
    at: 22_300,
    report: {
      agent: 'revisor#2',
      status: 'working',
      task: 'Conferindo acessibilidade e textos alternativos',
      progress: 15,
    },
  },
  {
    at: 23_800,
    report: { agent: 'revisor', progress: 65, task: 'Achou 2 ajustes de espaçamento no celular' },
  },
  {
    at: 24_400,
    report: {
      agent: 'revisor#2',
      progress: 55,
      task: 'Revisando 3 de 5 imagens sem texto alternativo',
    },
  },
  {
    at: 25_000,
    report: {
      agent: 'dev',
      status: 'working',
      task: 'Corrigindo os 2 ajustes do Revisor',
      progress: 94,
    },
  },
  {
    at: 26_800,
    report: { agent: 'dev', status: 'done', task: 'Landing pronta, sem avisos no build' },
  },
  {
    at: 27_200,
    report: {
      agent: 'revisor#2',
      status: 'done',
      task: 'Acessibilidade aprovada, textos alternativos completos',
    },
  },
  {
    at: 27_800,
    report: { agent: 'revisor', status: 'done', task: 'Tudo certo: aprovado para publicar' },
  },
  {
    at: 29_000,
    report: { agent: 'maestro', status: 'done', task: 'Consolidou o resultado para o usuário' },
  },
  {
    at: 30_200,
    finish: {
      status: 'done',
      summary:
        'Landing page pronta: pesquisa, texto, código e revisão feitos em paralelo, com dois revisores ao mesmo tempo.',
    },
  },
]

export interface LiveDemo {
  start: (userId: string) => LiveRun
  stopRun: (runId: string) => void
  stopUser: (userId: string) => void
  stopAll: () => void
}

interface DemoTimers {
  userId: string
  timers: Set<ReturnType<typeof setTimeout>>
}

export function createLiveDemo(hub: LiveHub, steps: readonly DemoStep[] = DEMO_STEPS): LiveDemo {
  const byRun = new Map<string, DemoTimers>()

  function stopRun(runId: string): void {
    for (const timer of byRun.get(runId)?.timers ?? []) clearTimeout(timer)
    byRun.delete(runId)
  }

  return {
    start: (userId) => {
      const run = hub.start(userId, {
        title: 'Landing page de lançamento',
        goal: 'Criar a landing page do lançamento com pesquisa, texto, código e revisão.',
        workflowId: null,
        clientName: 'Demonstração',
        demo: true,
        team: DEMO_TEAM,
      })
      const entry: DemoTimers = { userId, timers: new Set() }
      byRun.set(run.id, entry)
      for (const step of steps) {
        const timer = setTimeout(() => {
          entry.timers.delete(timer)
          if (entry.timers.size === 0) byRun.delete(run.id)
          if ('report' in step) hub.report(userId, run.id, step.report)
          else hub.finish(userId, run.id, step.finish)
        }, step.at)
        entry.timers.add(timer)
      }
      return run
    },
    stopRun,
    stopUser: (userId) => {
      for (const [runId, entry] of [...byRun]) if (entry.userId === userId) stopRun(runId)
    },
    stopAll: () => {
      for (const runId of [...byRun.keys()]) stopRun(runId)
    },
  }
}
