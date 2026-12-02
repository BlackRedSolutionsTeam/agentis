import { describe, expect, it } from 'vitest'
import { analyzeDelegations } from '../delegation'
import { createWorkspace } from '../workspaceOps'
import type { Workspace } from '../types'
import { applyOps, type ApplyOpsSuccess } from './applyOps'
import { MAX_OPS_PER_BATCH, opSchema, type Op } from './opSchema'
import { organizeAll, placeNodes, unplacedNodeIds } from './placeNodes'

function emptyWorkspace(): Workspace {
  const created = createWorkspace('Time')
  if (!created.ok) throw new Error(created.error.message)
  return created.value
}

function ops(...items: unknown[]): Op[] {
  return items.map((item) => opSchema.parse(item))
}

function mustApply(ws: Workspace, batch: Op[], autoLayout = true): ApplyOpsSuccess {
  const result = applyOps(ws, batch, { autoLayout })
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

const TEAM = ops(
  { op: 'create_agent', ref: 'orq', name: 'Orquestrador', description: 'Coordena.' },
  { op: 'create_agent', ref: 'rev', name: 'Revisor', description: 'Revisa.' },
  { op: 'create_agent', ref: 'tst', name: 'Testador', description: 'Testa.' },
  { op: 'create_agent', ref: 'lint', name: 'Linter', description: 'Lint.' },
  { op: 'create_skill', ref: 'sk', name: 'Revisar código', description: 'Revisa.' },
  { op: 'delegate', from: '$orq', to: '$rev' },
  { op: 'delegate', from: '$orq', to: '$tst' },
  { op: 'delegate', from: '$tst', to: '$lint' },
  { op: 'link_skill', agent: '$rev', skill: '$sk' },
)

describe('applyOps', () => {
  it('monta orquestrador, subs, sub de sub e skills numa chamada', () => {
    const done = mustApply(emptyWorkspace(), TEAM)
    const { workspace } = done
    expect(workspace.agents.map((agent) => agent.slug)).toEqual([
      'orquestrador',
      'revisor',
      'testador',
      'linter',
    ])
    expect(workspace.delegations).toHaveLength(3)
    expect(workspace.links).toHaveLength(1)
    const roles = analyzeDelegations(workspace).roles
    const roleOf = (slug: string) =>
      roles.get(workspace.agents.find((agent) => agent.slug === slug)?.id ?? '')
    expect(roleOf('orquestrador')).toBe('orchestrator')
    expect(roleOf('testador')).toBe('subagent')
    expect(roleOf('linter')).toBe('subagent')
    expect(done.created.map((item) => item.ref)).toEqual(['$orq', '$rev', '$tst', '$lint', '$sk'])
    expect(done.applied).toBe(TEAM.length)
  })

  it('organiza em camadas quando nenhuma posição vem no lote', () => {
    const { workspace, laidOut } = mustApply(emptyWorkspace(), TEAM)
    expect(laidOut).toBe(5)
    const x = (slug: string) => workspace.agents.find((agent) => agent.slug === slug)?.position.x
    expect(x('orquestrador')).toBeLessThan(x('revisor') ?? 0)
    expect(x('testador')).toBeLessThan(x('linter') ?? 0)
    const positions = new Set(
      [...workspace.agents, ...workspace.skills].map(
        (node) => `${node.position.x},${node.position.y}`,
      ),
    )
    expect(positions.size).toBe(5)
  })

  it('respeita a posição informada e o autoLayout desligado', () => {
    const batch = ops(
      { op: 'create_agent', name: 'A', position: { x: 500, y: 40 } },
      { op: 'create_agent', name: 'B' },
    )
    const placed = mustApply(emptyWorkspace(), batch)
    expect(placed.workspace.agents[0]?.position).toEqual({ x: 500, y: 40 })
    expect(placed.laidOut).toBe(1)
    const raw = mustApply(emptyWorkspace(), batch, false)
    expect(raw.laidOut).toBe(0)
    expect(raw.workspace.agents[1]?.position).toEqual({ x: 0, y: 0 })
  })

  it('novos nós ficam à direita do que já estava posicionado', () => {
    const first = mustApply(emptyWorkspace(), TEAM).workspace
    const next = mustApply(first, ops({ op: 'create_agent', name: 'Novo' })).workspace
    const maxRight = Math.max(...first.agents.map((agent) => agent.position.x + 248))
    expect(next.agents.at(-1)?.position.x).toBeGreaterThanOrEqual(maxRight)
  })

  it('é atômico: erro no meio devolve índice e não muda nada', () => {
    const before = mustApply(emptyWorkspace(), TEAM).workspace
    const result = applyOps(
      before,
      ops(
        { op: 'create_agent', name: 'Extra' },
        { op: 'delegate', from: 'orquestrador', to: 'fantasma' },
      ),
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toMatchObject({ index: 1, op: 'delegate', code: 'ref-not-found' })
    expect(result.error.candidates).toContain('orquestrador ("Orquestrador")')
    expect(before.agents).toHaveLength(4)
  })

  it('delegate grava a etapa e, numa delegação que já existe, só troca a etapa', () => {
    const ws = mustApply(emptyWorkspace(), TEAM).workspace
    const staged = mustApply(
      ws,
      ops(
        { op: 'delegate', from: 'orquestrador', to: 'testador', step: 1 },
        { op: 'delegate', from: 'orquestrador', to: 'revisor', step: 2 },
      ),
    ).workspace
    expect(staged.delegations).toHaveLength(ws.delegations.length)
    const analysis = analyzeDelegations(staged)
    const orq = staged.agents.find((agent) => agent.slug === 'orquestrador')?.id ?? ''
    const slugs = (analysis.delegates.get(orq) ?? []).map(
      (id) => staged.agents.find((agent) => agent.id === id)?.slug,
    )
    expect(slugs).toEqual(['testador', 'revisor'])
    const cleared = mustApply(
      staged,
      ops({ op: 'delegate', from: 'orquestrador', to: 'testador', step: null }),
    ).workspace
    expect(cleared.delegations.some((item) => item.step === 1)).toBe(false)
    expect(opSchema.safeParse({ op: 'delegate', from: 'a', to: 'b', step: 0 }).success).toBe(false)
  })

  it('aceita id, slug e nome exato, e avisa nome repetido', () => {
    const ws = mustApply(emptyWorkspace(), TEAM).workspace
    const lead = ws.agents[0]
    if (lead === undefined) throw new Error('sem agente')
    for (const ref of [lead.id, lead.slug, lead.name, lead.name.toUpperCase()]) {
      const result = applyOps(ws, ops({ op: 'update_agent', agent: ref, set: { model: 'opus' } }))
      expect(result.ok).toBe(true)
    }
    const twice = mustApply(
      ws,
      ops({ op: 'create_agent', name: 'Revisor' }, { op: 'create_agent', name: 'Revisor' }),
    ).workspace
    const clash = applyOps(twice, ops({ op: 'delete_agent', agent: 'Revisor' }))
    expect(clash.ok).toBe(false)
    if (!clash.ok) {
      expect(clash.error.code).toBe('ref-ambiguous')
      expect(clash.error.candidates).toEqual(
        expect.arrayContaining(['revisor ("Revisor")', 'revisor-2 ("Revisor")']),
      )
    }
  })

  it('recusa auto-delegação e rótulo repetido e referência $ desconhecida', () => {
    const self = applyOps(
      emptyWorkspace(),
      ops({ op: 'create_agent', ref: 'a', name: 'A' }, { op: 'delegate', from: '$a', to: '$a' }),
    )
    expect(self.ok).toBe(false)
    if (!self.ok) expect(self.error).toMatchObject({ index: 1, code: 'delegation-self' })

    const dup = applyOps(
      emptyWorkspace(),
      ops({ op: 'create_agent', ref: 'a', name: 'A' }, { op: 'create_skill', ref: 'a', name: 'S' }),
    )
    expect(dup.ok).toBe(false)
    if (!dup.ok) expect(dup.error.code).toBe('ref-duplicated')

    const unknown = applyOps(emptyWorkspace(), ops({ op: 'delete_agent', agent: '$nada' }))
    expect(unknown.ok).toBe(false)
    if (!unknown.ok) expect(unknown.error.message).toContain('Unknown batch reference')

    const kind = applyOps(
      emptyWorkspace(),
      ops({ op: 'create_skill', ref: 's', name: 'S' }, { op: 'delete_agent', agent: '$s' }),
    )
    expect(kind.ok).toBe(false)
    if (!kind.ok) expect(kind.error.code).toBe('ref-wrong-kind')
  })

  it('repetir ligação ou delegação não falha e vira nota', () => {
    const ws = mustApply(emptyWorkspace(), TEAM).workspace
    const done = mustApply(
      ws,
      ops(
        { op: 'delegate', from: 'orquestrador', to: 'revisor' },
        { op: 'link_skill', agent: 'revisor', skill: 'revisar-codigo' },
        { op: 'unlink_skill', agent: 'linter', skill: 'revisar-codigo' },
        { op: 'undelegate', from: 'revisor', to: 'linter' },
      ),
    )
    expect(done.notes).toHaveLength(4)
    expect(done.workspace.delegations).toHaveLength(3)
    expect(done.workspace.links).toHaveLength(1)
  })

  it('permite ciclo e apagar agente remove as delegações dele', () => {
    const ws = mustApply(emptyWorkspace(), TEAM).workspace
    const cycle = mustApply(ws, ops({ op: 'delegate', from: 'linter', to: 'orquestrador' }))
    expect(analyzeDelegations(cycle.workspace).cycles.length).toBe(1)
    const removed = mustApply(ws, ops({ op: 'delete_agent', agent: 'testador' })).workspace
    expect(removed.delegations).toHaveLength(1)
  })

  it('slug repetido na criação falha e o lote inteiro volta atrás', () => {
    const result = applyOps(
      emptyWorkspace(),
      ops(
        { op: 'create_agent', name: 'A', slug: 'dono' },
        { op: 'create_agent', name: 'B', slug: 'dono' },
      ),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatchObject({ index: 1, code: 'slug-duplicated' })
  })

  it('cria, atualiza e remove arquivos de apoio da skill', () => {
    const created = mustApply(
      emptyWorkspace(),
      ops({
        op: 'create_skill',
        name: 'Doc',
        files: [{ path: 'references/api.md', content: 'v1' }],
      }),
    ).workspace
    const changed = mustApply(
      created,
      ops({
        op: 'update_skill',
        skill: 'doc',
        set: { description: 'Escreve docs.' },
        upsertFiles: [
          { path: 'references/API.md', content: 'v2' },
          { path: 'scripts/run.sh', content: 'echo' },
        ],
      }),
    ).workspace
    expect(changed.skills[0]?.files.map((file) => [file.path, file.content])).toEqual([
      ['references/api.md', 'v2'],
      ['scripts/run.sh', 'echo'],
    ])
    const removed = mustApply(
      changed,
      ops({ op: 'update_skill', skill: 'doc', removeFiles: ['scripts/run.sh'] }),
    ).workspace
    expect(removed.skills[0]?.files).toHaveLength(1)
    const missing = applyOps(
      removed,
      ops({ op: 'update_skill', skill: 'doc', removeFiles: ['nada.md'] }),
    )
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.error.code).toBe('file-not-found')
  })

  it('caminho de arquivo inseguro é recusado', () => {
    for (const path of ['../segredo.md', '/etc/passwd', 'SKILL.md', '.oculto']) {
      const result = applyOps(
        emptyWorkspace(),
        ops({ op: 'create_skill', name: 'X', files: [{ path, content: 'a' }] }),
      )
      expect(result.ok, path).toBe(false)
      if (!result.ok) expect(result.error.code).toBe('file-path-invalid')
    }
  })

  it('atualização vazia e lote vazio ou grande demais são recusados', () => {
    const ws = mustApply(emptyWorkspace(), TEAM).workspace
    const empty = applyOps(ws, ops({ op: 'update_agent', agent: 'revisor', set: {} }))
    expect(empty.ok).toBe(false)
    if (!empty.ok) expect(empty.error.code).toBe('empty-update')
    const none = applyOps(ws, [])
    expect(none.ok).toBe(false)
    const huge = Array.from({ length: MAX_OPS_PER_BATCH + 1 }, () =>
      opSchema.parse({ op: 'create_agent', name: 'X' }),
    )
    const tooMany = applyOps(emptyWorkspace(), huge)
    expect(tooMany.ok).toBe(false)
    if (!tooMany.ok) expect(tooMany.error.code).toBe('too-many-ops')
  })

  it('renomeia o workflow', () => {
    const done = mustApply(
      emptyWorkspace(),
      ops({ op: 'update_workflow', set: { name: 'Novo nome', description: 'Texto' } }),
    )
    expect(done.workspace.name).toBe('Novo nome')
    expect(done.workspace.description).toBe('Texto')
  })

  it('grava exportOptions parciais pelo update_workflow', () => {
    const done = mustApply(
      emptyWorkspace(),
      ops({ op: 'update_workflow', set: { exportOptions: { maxDepth: 3, board: false } } }),
    )
    expect(done.workspace.exportOptions).toMatchObject({
      maxDepth: 3,
      board: false,
      delegationMode: 'central',
      sessionTimeoutMinutes: 15,
    })
    expect(done.workspace.name).toBe('Time')
  })

  it('recusa exportOptions fora da faixa', () => {
    expect(
      opSchema.safeParse({ op: 'update_workflow', set: { exportOptions: { maxDepth: 11 } } })
        .success,
    ).toBe(false)
    expect(
      opSchema.safeParse({
        op: 'update_workflow',
        set: { exportOptions: { allowedCommands: ['a\nb'] } },
      }).success,
    ).toBe(false)
  })

  it('o schema recusa operação desconhecida e campo fora do domínio', () => {
    expect(opSchema.safeParse({ op: 'drop_table' }).success).toBe(false)
    expect(opSchema.safeParse({ op: 'create_agent', name: 'A', color: 'preto' }).success).toBe(
      false,
    )
    expect(opSchema.safeParse({ op: 'create_agent', ref: '1ruim', name: 'A' }).success).toBe(false)
  })
})

describe('placeNodes', () => {
  it('organizeAll e unplacedNodeIds', () => {
    const raw = mustApply(emptyWorkspace(), TEAM, false).workspace
    expect(unplacedNodeIds(raw).size).toBe(5)
    const organized = organizeAll(raw)
    expect(organized.moved).toBe(5)
    expect(unplacedNodeIds(organized.workspace).size).toBeLessThanOrEqual(1)
    expect(placeNodes(raw, new Set()).moved).toBe(0)
  })
})

describe('applyOps edits', () => {
  function withTeam(): Workspace {
    return mustApply(
      emptyWorkspace(),
      ops(
        {
          op: 'create_agent',
          name: 'Revisor',
          description: 'Revisa diffs.',
          instructions: 'Leia docs/api.md.\nDepois revise.\nFim.',
        },
        {
          op: 'create_skill',
          name: 'Doc',
          description: 'Usa docs.',
          instructions: 'Passo 1\nPasso 2',
          files: [{ path: 'references/api.md', content: 'GET /a\nGET /b' }],
        },
      ),
    ).workspace
  }

  it('troca um trecho das instruções do agente sem reenviar tudo', () => {
    const { workspace } = mustApply(
      withTeam(),
      ops({
        op: 'update_agent',
        agent: 'revisor',
        edits: [
          { oldText: 'docs/api.md', newText: 'docs/contrato.md' },
          { oldText: 'Revisa diffs.', newText: 'Revisa PRs.', field: 'description' },
        ],
      }),
    )
    const agent = workspace.agents[0]
    expect(agent?.instructions).toBe('Leia docs/contrato.md.\nDepois revise.\nFim.')
    expect(agent?.description).toBe('Revisa PRs.')
  })

  it('edita SKILL.md e arquivo de apoio da skill', () => {
    const { workspace } = mustApply(
      withTeam(),
      ops({
        op: 'update_skill',
        skill: 'doc',
        edits: [
          { oldText: 'Passo 2', newText: 'Passo 2\nPasso 3' },
          { path: 'references/api.md', oldText: 'GET /b', newText: 'POST /b' },
        ],
      }),
    )
    const skill = workspace.skills[0]
    expect(skill?.instructions).toBe('Passo 1\nPasso 2\nPasso 3')
    expect(skill?.files[0]?.content).toBe('GET /a\nPOST /b')
  })

  it('recusa trecho ausente ou repetido e não grava nada', () => {
    const ws = withTeam()
    const missing = applyOps(
      ws,
      ops({ op: 'update_agent', agent: 'revisor', edits: [{ oldText: 'nada', newText: 'x' }] }),
    )
    expect(missing.ok).toBe(false)
    if (!missing.ok) {
      expect(missing.error.code).toBe('edit-not-found')
      expect(missing.error.message).toContain('edits[0]')
    }
    const repeated = applyOps(
      ws,
      ops({
        op: 'update_skill',
        skill: 'doc',
        edits: [
          { oldText: 'Passo 1', newText: 'Passo um' },
          { oldText: 'Passo', newText: 'Etapa' },
        ],
      }),
    )
    expect(repeated.ok).toBe(false)
    if (!repeated.ok) {
      expect(repeated.error.code).toBe('edit-ambiguous')
      expect(repeated.error.message).toContain('edits[1]')
      expect(repeated.error.message).toContain('2 times')
    }
  })

  it('aponta os arquivos existentes quando o path da edição não existe', () => {
    const result = applyOps(
      withTeam(),
      ops({
        op: 'update_skill',
        skill: 'doc',
        edits: [{ path: 'refs/x.md', oldText: 'a', newText: 'b' }],
      }),
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.candidates).toEqual(['references/api.md'])
  })

  it('pede set ou edits quando a atualização vem vazia', () => {
    const result = applyOps(withTeam(), ops({ op: 'update_agent', agent: 'revisor', edits: [] }))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('empty-update')
  })
})
