import { describe, expect, it } from 'vitest'
import { LIMITS } from '../limits'
import { parseAgentFile } from './parseAgentFile'
import campos from './fixtures/invalido-campos.agent?raw'
import formato from './fixtures/invalido-formato.agent?raw'
import json from './fixtures/invalido-json.agent?raw'
import orfa from './fixtures/invalido-ligacao-orfa.agent?raw'
import futura from './fixtures/invalido-versao-futura.agent?raw'
import delegacaoDuplicada from './fixtures/invalido-delegacao-duplicada.agent?raw'
import delegacaoOrfa from './fixtures/invalido-delegacao-orfa.agent?raw'
import delegacaoPropria from './fixtures/invalido-delegacao-propria.agent?raw'
import v1completo from './fixtures/v1-completo.agent?raw'
import v1minimo from './fixtures/v1-minimo.agent?raw'
import v2completo from './fixtures/v2-completo.agent?raw'
import v2minimo from './fixtures/v2-minimo.agent?raw'
import v4completo from './fixtures/v4-completo.agent?raw'
import v4minimo from './fixtures/v4-minimo.agent?raw'
import completo from './fixtures/v5-completo.agent?raw'
import minimo from './fixtures/v5-minimo.agent?raw'

function messagesOf(text: string): string[] {
  const result = parseAgentFile(text)
  if (result.ok) throw new Error('esperava erro')
  return result.errors.map((error) => error.message)
}

describe('parseAgentFile', () => {
  it('lê o arquivo completo', () => {
    const result = parseAgentFile(completo)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.workspace.agents).toHaveLength(6)
    expect(result.workspace.skills[0]?.files[0]?.path).toBe('references/guia.md')
    expect(result.workspace.links).toHaveLength(3)
    expect(result.workspace.delegations).toHaveLength(5)
    expect(result.migratedFrom).toBeUndefined()
    expect(result.workspace.exportOptions).toEqual({
      delegationMode: 'sessions',
      board: false,
      maxDepth: 3,
      sessionTimeoutMinutes: 30,
      allowedCommands: ['npm test', 'git status'],
      codexSandboxNetwork: true,
      maxConcurrency: 4,
    })
    expect(result.workspace.inputs).toEqual([
      {
        name: 'pr',
        description: 'Número do pull request a revisar.',
        required: true,
        example: '123',
      },
      {
        name: 'foco',
        description: 'Área que merece mais atenção.',
        required: false,
        example: '',
      },
    ])
  })

  it('migra a v4 para a v5 com inputs vazio e maxConcurrency padrão', () => {
    for (const fixture of [v4completo, v4minimo]) {
      const result = parseAgentFile(fixture)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.migratedFrom).toBe(4)
      expect(result.workspace.inputs).toEqual([])
      expect(result.workspace.exportOptions.maxConcurrency).toBe(3)
    }
  })

  it('recusa parâmetro com nome inválido ou repetido', () => {
    const envelope = JSON.parse(completo) as { workspace: { inputs: { name: string }[] } }
    const [first, second] = envelope.workspace.inputs
    if (first === undefined || second === undefined) throw new Error('fixture sem inputs')
    second.name = first.name
    expect(parseAgentFile(JSON.stringify(envelope)).ok).toBe(false)
    second.name = 'Foco'
    expect(parseAgentFile(JSON.stringify(envelope)).ok).toBe(false)
  })

  it('recusa maxConcurrency fora da faixa', () => {
    const envelope = JSON.parse(completo) as {
      workspace: { exportOptions: { maxConcurrency: number } }
    }
    envelope.workspace.exportOptions.maxConcurrency = 17
    expect(parseAgentFile(JSON.stringify(envelope)).ok).toBe(false)
  })

  it('migra o arquivo v2 para a v3 com as opções de delegação padrão e informa a origem', () => {
    for (const fixture of [v2completo, v2minimo]) {
      const result = parseAgentFile(fixture)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.migratedFrom).toBe(2)
      expect(result.workspace.exportOptions).toEqual({
        delegationMode: 'central',
        board: true,
        maxDepth: 5,
        sessionTimeoutMinutes: 15,
        allowedCommands: [],
        codexSandboxNetwork: false,
        maxConcurrency: 3,
      })
    }
  })

  it('recusa opções de delegação fora da faixa', () => {
    const envelope = JSON.parse(completo) as { workspace: { exportOptions: { maxDepth: number } } }
    envelope.workspace.exportOptions.maxDepth = 11
    expect(parseAgentFile(JSON.stringify(envelope)).ok).toBe(false)
  })

  it('migra o arquivo v1 para a v2 com delegations vazio e informa a origem', () => {
    const result = parseAgentFile(v1completo)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.migratedFrom).toBe(1)
    expect(result.workspace.delegations).toEqual([])
    expect(result.workspace.agents).toHaveLength(2)
    expect(parseAgentFile(v1minimo).ok).toBe(true)
  })

  it('recusa delegação para agente inexistente', () => {
    expect(parseAgentFile(delegacaoOrfa)).toMatchObject({
      ok: false,
      errors: [{ code: 'delegacao-orfa' }],
    })
    expect(messagesOf(delegacaoOrfa)[0]).toBe(
      'Uma delegação aponta para um agente de destino que não existe (ag-inexistente).',
    )
  })

  it('recusa delegação de um agente para ele mesmo', () => {
    expect(messagesOf(delegacaoPropria)).toEqual(['O agente "Coordenador" delega para ele mesmo.'])
  })

  it('recusa delegação repetida', () => {
    expect(messagesOf(delegacaoDuplicada)).toEqual([
      'O agente "Coordenador" já delega para "Líder de Squad" mais de uma vez.',
    ])
  })

  it('aceita ciclo sem travar', () => {
    const result = parseAgentFile(completo)
    expect(result.ok && result.workspace.delegations.map((item) => item.id)).toContain('dl-5')
  })

  it('lê o arquivo mínimo', () => {
    const result = parseAgentFile(minimo)
    expect(result.ok).toBe(true)
  })

  it('aceita BOM no começo', () => {
    expect(parseAgentFile(`${String.fromCharCode(0xfeff)}${completo}`).ok).toBe(true)
  })

  it('recusa arquivo acima de 20 MB sem ler o conteúdo', () => {
    const result = parseAgentFile('', LIMITS.agentFileBytes + 1)
    expect(result).toMatchObject({ ok: false, errors: [{ code: 'arquivo-grande' }] })
  })

  it('recusa JSON quebrado', () => {
    const result = parseAgentFile(json)
    expect(result).toMatchObject({ ok: false, errors: [{ code: 'json-invalido' }] })
    expect(messagesOf(json)[0]).toMatch(/^O arquivo não é um JSON válido: /)
  })

  it('recusa outro formato e valores que não são objeto', () => {
    expect(parseAgentFile(formato)).toMatchObject({
      ok: false,
      errors: [{ code: 'formato-desconhecido' }],
    })
    expect(parseAgentFile('[]')).toMatchObject({
      ok: false,
      errors: [{ code: 'formato-desconhecido' }],
    })
    expect(parseAgentFile('42')).toMatchObject({
      ok: false,
      errors: [{ code: 'formato-desconhecido' }],
    })
  })

  it('recusa versão futura com mensagem própria', () => {
    expect(parseAgentFile(futura)).toMatchObject({ ok: false, errors: [{ code: 'versao-futura' }] })
    expect(messagesOf(futura)[0]).toBe(
      'Este arquivo foi criado por uma versão mais nova do Agentis (formato v99; este app lê até a v5). Atualize o Agentis para abri-lo.',
    )
  })

  it.each([0, -1, 1.5, '1', null])('recusa version %j', (version) => {
    const envelope = JSON.stringify({ format: 'agentis.agent', version })
    expect(parseAgentFile(envelope)).toMatchObject({
      ok: false,
      errors: [{ code: 'versao-invalida' }],
    })
  })

  it('recusa ligação para item inexistente', () => {
    expect(parseAgentFile(orfa)).toMatchObject({ ok: false, errors: [{ code: 'ligacao-orfa' }] })
    expect(messagesOf(orfa)[0]).toContain('uma skill que não existe (sk-inexistente)')
  })

  it('lista todos os campos inválidos em português, com o caminho legível', () => {
    const messages = messagesOf(campos)
    expect(messages).toContain('Agente "Revisor de Código" › descrição: no máximo 1024 caracteres.')
    expect(messages).toContain(
      'Skill "Padrões de teste" › slug: use letras minúsculas, números e hífens, começando por letra.',
    )
    expect(messages).toContain(
      'Skill "Checklist de PR" › arquivo "../x" › caminho: caminho inválido.',
    )
  })

  it('aponta campo ausente', () => {
    const data = JSON.parse(completo) as { workspace: { agents: { color?: string }[] } }
    delete data.workspace.agents[0]?.color
    expect(messagesOf(JSON.stringify(data))).toContain(
      'Agente "Revisor de Código" › cor: campo obrigatório ausente.',
    )
  })

  it('troca ícone desconhecido por bot e descarta chaves desconhecidas', () => {
    const data = JSON.parse(completo) as {
      workspace: { agents: Record<string, unknown>[] }
    }
    const first = data.workspace.agents[0]
    if (first === undefined) throw new Error('agente')
    first.icon = 'icone-novo'
    first.extra = 'x'
    const result = parseAgentFile(JSON.stringify(data))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.workspace.agents[0]?.icon).toBe('bot')
    expect(result.workspace.agents[0]).not.toHaveProperty('extra')
  })

  it('detecta ids, slugs, ligações e arquivos duplicados', () => {
    const data = JSON.parse(completo) as {
      workspace: {
        agents: { id: string; slug: string }[]
        skills: { slug: string; files: { id: string; path: string; content: string }[] }[]
        links: { id: string; agentId: string; skillId: string; createdAt: string }[]
      }
    }
    const { agents, skills, links } = data.workspace
    const [firstAgent, secondAgent] = agents
    const [firstSkill, secondSkill] = skills
    const [firstLink, secondLink] = links
    if (!firstAgent || !secondAgent || !firstSkill || !secondSkill || !firstLink || !secondLink)
      throw new Error('dados')
    secondAgent.slug = firstAgent.slug
    secondSkill.slug = firstSkill.slug
    links.push({ ...firstLink, id: 'ln-dup' })
    secondLink.id = firstLink.id
    firstSkill.files.push({ id: 'fl-9', path: 'REFERENCES/Guia.md', content: '' })
    const codes = parseAgentFile(JSON.stringify(data))
    expect(codes.ok).toBe(false)
    if (codes.ok) return
    const found = new Set(codes.errors.map((error) => error.code))
    expect(found).toEqual(
      new Set(['id-duplicado', 'slug-duplicado', 'ligacao-duplicada', 'arquivo-duplicado']),
    )
  })
})
