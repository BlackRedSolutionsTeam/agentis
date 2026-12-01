import type { AgentisConfig } from '@agentis/runtime'
import { describe, expect, it } from 'vitest'
import { EXPORT_TARGET_IDS, type ExportTargetId } from '../../types'
import { prepareExport } from '../emit/prepare'
import { buildDelegationChain, buildExampleTeam, patchAgent, withOptions } from '../exportFixtures'
import { buildAgentisConfig, serializeAgentisConfig } from './agentisConfig'

function configOf(
  ws = buildExampleTeam(),
  targets: readonly ExportTargetId[] = EXPORT_TARGET_IDS,
): AgentisConfig {
  return buildAgentisConfig({
    plan: prepareExport(ws),
    targets,
    workspaceSlug: 'time-exemplo',
    generatedBy: 'Agentis 0.1.0',
  })
}

describe('buildAgentisConfig', () => {
  it('o mapa é igual ao grafo e a raiz é o coordenador', () => {
    const config = configOf()
    expect(config.raizes).toEqual(['coordenador'])
    expect(config.agentes['coordenador']?.delega).toEqual(['revisor-de-codigo', 'redator-tecnico'])
    expect(config.agentes['revisor-de-codigo']?.delega).toEqual(['analista-de-testes'])
    expect(config.agentes['analista-de-testes']).toEqual({
      nome: 'Analista de Testes',
      delega: [],
      edita: true,
    })
  })

  it('tem uma raiz por componente e a raiz de ciclo é o primeiro membro', () => {
    const cycle = configOf(buildDelegationChain(3, { cycle: true }))
    expect(cycle.raizes).toEqual(['agente-1'])
    const ws = buildExampleTeam()
    const second = {
      ...ws,
      agents: ws.agents,
    }
    expect(configOf(second).raizes).toHaveLength(1)
  })

  it('edita vem das ferramentas permitidas', () => {
    const ws = patchAgent(buildExampleTeam(), 2, { tools: ['Read', 'Grep'] })
    expect(configOf(ws).agentes['redator-tecnico']?.edita).toBe(false)
    const bash = patchAgent(buildExampleTeam(), 2, { tools: ['Bash'] })
    expect(configOf(bash).agentes['redator-tecnico']?.edita).toBe(true)
  })

  it('copia limites e opções', () => {
    const ws = withOptions(buildExampleTeam(), {
      delegationMode: 'sessions',
      board: false,
      maxDepth: 7,
      sessionTimeoutMinutes: 30,
      allowedCommands: ['npm test'],
      codexSandboxNetwork: true,
    })
    const config = configOf(ws)
    expect(config).toMatchObject({
      modo: 'sessoes',
      quadro: false,
      limites: { profundidade: 7, tempoPorDelegacaoMin: 30, repeticoesNaPilha: 2 },
      sessoes: {
        comandosPermitidos: ['npm test'],
        codexRedeNoSandbox: true,
        experimentais: false,
      },
    })
  })

  it('os destinos seguem a ordem canônica e a ferramenta padrão é o primeiro', () => {
    const a = configOf(buildExampleTeam(), ['gemini-cli', 'codex'])
    expect(a.destinos).toEqual(['codex', 'gemini'])
    expect(a.ferramentaPadrao).toBe('codex')
    expect(serializeAgentisConfig(configOf(buildExampleTeam(), ['codex', 'gemini-cli']))).toBe(
      serializeAgentisConfig(a),
    )
  })

  it('serializa com 2 espaços e LF no fim', () => {
    const text = serializeAgentisConfig(configOf())
    expect(text.endsWith('}\n')).toBe(true)
    expect(text).toContain('\n  "versao": 1,')
  })
})
