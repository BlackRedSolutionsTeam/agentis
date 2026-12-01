# Servidor MCP do Agentis

A API expõe um servidor MCP remoto em `POST /api/mcp` (`MCP_PUBLIC_URL`, padrão `http://localhost:3000/api/mcp`). Ele deixa uma IA (Claude Code, Cursor, Codex, Claude Desktop e outros clientes MCP) ler e montar os workflows do usuário: agentes, skills, ligações e delegação entre agentes (orquestrador, sub-agentes). A IA age em nome do dono do token, só nos workflows dele.

## Como funciona

- Transporte: Streamable HTTP, sem sessão (stateless). Cada requisição é independente; `GET` e `DELETE` em `/api/mcp` respondem 405.
- SDK: `@modelcontextprotocol/server` 2.4.0 (linha estável v2, protocolo 2026-07-28, que atende também clientes da era 2025 por `initialize`). O pacote `@modelcontextprotocol/sdk` 1.x é a linha de manutenção e não implementa a especificação atual. Conferido no npm em 2026-11-30.
- Autenticação: `Authorization: Bearer agt_...` (token pessoal). Cookie de sessão não vale no MCP. Token na URL é recusado.
- Escritas usam as mesmas funções puras de `packages/core` do canvas (`addAgent`, `delegate`, `connect` e as outras) por `applyOps`, dentro de `mutateWorkflow` (transação com `select ... for update`, confere a revisão, valida o documento inteiro, atualiza contagens e miniatura e publica o evento de tempo real depois do commit).
- Código: `apps/api/src/mcp` (rota, servidor, ferramentas, recurso, prompt) e `packages/core/src/commands` (`applyOps`, `opSchema`, referências, posicionamento).

## Criar o token

Na área da conta, página "Conectar IA": escolha nome, escopo e validade; o token aparece uma única vez (guarde-o). Pela API REST (com sessão):

```bash
curl -b cookies.txt -H 'Origin: http://localhost:5173' -H 'Content-Type: application/json' \
  -d '{"name":"Claude Code","scope":"write","expiresInDays":30}' \
  http://localhost:5173/api/mcp-tokens
```

| Escopo  | O que permite                                                               |
| ------- | --------------------------------------------------------------------------- |
| `read`  | Só as 9 ferramentas de leitura. As de escrita nem aparecem em `tools/list`. |
| `write` | Tudo (inclui leitura): as 29 ferramentas.                                   |

Validade: 7, 30, 90 ou 365 dias. Até 20 tokens ativos por conta. O token fica no banco só como `sha256`. Revogar vale na hora; trocar a senha ou excluir a conta revoga todos. A lista mostra o último uso e o cliente (primeiro item do `User-Agent`, por exemplo `claude-code/2.1.0`).

## Conectar cada cliente

Use uma variável de ambiente para o token, para não gravá-lo em arquivo que vá para o Git.

**Claude Code**

```bash
claude mcp add --transport http --scope user agentis http://localhost:3000/api/mcp \
  --header "Authorization: Bearer $AGENTIS_TOKEN"
```

Ou, num `.mcp.json` do projeto: `{"mcpServers":{"agentis":{"type":"http","url":"http://localhost:3000/api/mcp","headers":{"Authorization":"Bearer ${AGENTIS_TOKEN}"}}}}`.

**Codex** (`~/.codex/config.toml`)

```toml
[mcp_servers.agentis]
url = "http://localhost:3000/api/mcp"
bearer_token_env_var = "AGENTIS_TOKEN"
```

**Cursor** (`.cursor/mcp.json`; formato de `headers` não confirmado na documentação atual, confira a página de MCP do Cursor se não conectar)

```json
{
  "mcpServers": {
    "agentis": {
      "url": "http://localhost:3000/api/mcp",
      "headers": { "Authorization": "Bearer ${env:AGENTIS_TOKEN}" }
    }
  }
}
```

**Claude Desktop** (`claude_desktop_config.json`; não aceita cabeçalho fixo em conector remoto, então usa a ponte de terceiros `mcp-remote`, com Node instalado)

```json
{
  "mcpServers": {
    "agentis": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote@0.17.2",
        "http://localhost:3000/api/mcp",
        "--header",
        "Authorization:Bearer ${AGENTIS_TOKEN}"
      ],
      "env": { "AGENTIS_TOKEN": "agt_..." }
    }
  }
}
```

Em produção troque a URL pela pública (`MCP_PUBLIC_URL`) e inclua o host em `MCP_ALLOWED_HOSTS`. Em desenvolvimento a API escuta em `127.0.0.1:3000` e o MCP funciona direto nessa porta ou pelo proxy do Vite (`http://127.0.0.1:5173/api/mcp`, o host do site entra na lista sozinho); os trechos da página Conectar IA usam a origem do site.

## Ferramentas

Nomes em `snake_case`, descrições em inglês escritas para o modelo, entradas validadas com zod, saída em `structuredContent` enxuto mais uma linha de resumo. Itens de workflow (`agent`, `skill`, `from`, `to`) aceitam id, slug ou nome exato; nome repetido dá erro com a lista de slugs. Toda escrita aceita `expectedRevision` (opcional) e devolve a nova `revision`.

### Leitura (escopo `read`)

| Ferramenta           | Entrada                                                                              | Saída                                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_workflows`     | `query?`, `sort?`, `order?`, `limit?` ≤ 50, `offset?`, `projectId?` (id ou `"none"`) | `{ items: [{ id, name, description, counts, revision, updatedAt, lastEditSource, project: { id, name } \| null }], total }`                                                                               |
| `get_workflow`       | `workflowId`                                                                         | Metadados, `project`, contagens e resumo de problemas                                                                                                                                                     |
| `get_workflow_graph` | `workflowId`, `include?: ["instructions","positions"]`                               | `{ name, revision, agents: [{ id, slug, name, role, description, model, color, icon, tools, skills, delegatesTo, delegateSteps?, calledBy }], skills: [{ id, slug, name, description, files, usedBy }] }` |
| `get_agent`          | `workflowId`, `agent`                                                                | Agente completo, com instruções                                                                                                                                                                           |
| `get_skill`          | `workflowId`, `skill`                                                                | Skill completa; arquivos de apoio com conteúdo até cerca de 100 mil caracteres                                                                                                                            |
| `list_problems`      | `workflowId`, `targets?`                                                             | `{ errors, warnings, issues, omitted, revision, delegationDepth: { maxChain, longestChain, cycles, byTarget } }`                                                                                          |
| `preview_export`     | `workflowId`, `targets[]`, `showFiles?` ≤ 5                                          | `{ blocked, issues, tree, files: [{ path, bytes }], warnings, contents }`; nada é gravado                                                                                                                 |
| `export_agent_file`  | `workflowId`                                                                         | `{ fileName, content, bytes }` com o texto do `.agent` (até 512 KB)                                                                                                                                       |
| `list_projects`      |                                                                                      | `{ items: [{ id, name, color, workflowCount }], unassignedCount }` na ordem do painel                                                                                                                     |

`role` é derivado das delegações: `orchestrator` (delega e ninguém o aciona), `subagent` (acionado por outro agente, pode delegar também) ou `agent` (sem delegação). `byTarget` repete, para cada destino, a profundidade máxima do workflow (`exportOptions.maxDepth`, 2 a 10, padrão 5) e se a cadeia mais longa cabe nela. Não há mais limite por destino: acima da profundidade nada é bloqueado e a exportação avisa com `delegation-cut` (o despacho além dela é recusado em execução). Ciclo é só informativo.

### Escrita (escopo `write`)

| Ferramenta                                     | Entrada                                                                             | Saída                                                              |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `create_workflow`                              | `name`, `description?`, `projectId?`                                                | `{ workflow }`                                                     |
| `rename_workflow`                              | `workflowId`, `name?`, `description?`, `expectedRevision?`                          | `{ workflow }`                                                     |
| `duplicate_workflow`                           | `workflowId`, `name?`, `projectId?`                                                 | `{ workflow }`                                                     |
| `delete_workflow`                              | `workflowId`, `confirmName` (nome exato)                                            | `{ deleted, restorableUntil }`                                     |
| `import_agent_file`                            | `content` (texto do `.agent`, até 5 MB), `name?`, `projectId?`                      | `{ workflow, migratedFrom? }`                                      |
| `create_agent`, `update_agent`, `delete_agent` | campos do agente; `agent` + `set`; `agent`                                          | `{ agent?, revision, notes }`                                      |
| `create_skill`, `update_skill`, `delete_skill` | campos da skill + `files?`; `skill` + `set?`/`upsertFiles?`/`removeFiles?`; `skill` | `{ skill?, revision, notes }`                                      |
| `link_skill`, `unlink_skill`                   | `workflowId`, `agent`, `skill`                                                      | `{ revision, notes }`                                              |
| `add_delegation`, `remove_delegation`          | `workflowId`, `from`, `to`, `step?` (só add: 1 a 20 ou `null`)                      | `{ revision, notes, warnings }`                                    |
| `apply_ops`                                    | `workflowId`, `ops[]` ≤ 200, `expectedRevision?`, `autoLayout?` (padrão `true`)     | `{ revision, applied, created, notes, counts, problems, laidOut }` |
| `organize_layout`                              | `workflowId`, `scope?: "unplaced" \| "all"`                                         | `{ revision, moved }`                                              |
| `create_project`                               | `name`, `color?`                                                                    | `{ project }`                                                      |
| `update_project`                               | `projectId`, `name?`, `color?`, `after?` (id ou `null` = primeiro)                  | `{ project }`                                                      |
| `move_workflow`                                | `workflowIds[]` (1 a 100), `projectId` ou `null` (sem projeto)                      | `{ moved }`                                                        |

`update_workflow` aceita `set.exportOptions` parcial (`delegationMode` `central` ou `sessions`, `board`, `maxDepth` 2 a 10, `sessionTimeoutMinutes` 1 a 60, `allowedCommands`, `codexSandboxNetwork`; RN-40). Valor fora da faixa é erro.

Projetos (RN-43 a RN-47): `create_workflow`, `duplicate_workflow` e `import_agent_file` aceitam `projectId` (duplicar sem ele mantém o projeto do original). `move_workflow` é tudo ou nada e não muda `revision`, `updatedAt` nem o documento. Não há ferramenta para excluir projeto: isso fica com a pessoa, no app. Antes de criar um workflow, se o usuário citar um cliente ou tema, o guia manda listar os projetos (`list_projects`) e perguntar ou usar o projeto.

`delete_workflow` marca o workflow como excluído; o app o restaura em até 1 hora (não há restauração pelo MCP). Repetir uma ligação ou delegação que já existe é um no-op com nota; auto-delegação é recusada; ciclo é permitido e volta em `warnings`.

### `apply_ops`: um fluxo inteiro numa chamada

Todo ou nada: se uma operação falha, o erro diz o índice (`ops[2] (delegate) failed: ...`, com candidatos) e nada é gravado. Operações: `create_agent`, `update_agent`, `delete_agent`, `create_skill`, `update_skill`, `delete_skill`, `link_skill`, `unlink_skill`, `delegate`, `undelegate`, `update_workflow`. Um item criado com `"ref": "orq"` é citado depois como `"$orq"`. Nós sem `position` são organizados em camadas (orquestrador, sub-agentes, skills) à direita do que já existe; `autoLayout: false` desliga isso.

```json
{
  "workflowId": "…",
  "ops": [
    {
      "op": "create_agent",
      "ref": "orq",
      "name": "Orquestrador",
      "description": "Divide o trabalho.",
      "instructions": "…",
      "icon": "brain"
    },
    {
      "op": "create_agent",
      "ref": "rev",
      "name": "Revisor",
      "description": "Revisa diffs.",
      "instructions": "…"
    },
    {
      "op": "create_agent",
      "ref": "tst",
      "name": "Testador",
      "description": "Escreve testes.",
      "instructions": "…"
    },
    {
      "op": "create_agent",
      "ref": "lint",
      "name": "Linter",
      "description": "Roda o lint.",
      "instructions": "…"
    },
    {
      "op": "create_skill",
      "ref": "cr",
      "name": "Revisão de código",
      "description": "Use ao revisar.",
      "instructions": "…",
      "files": [{ "path": "references/checklist.md", "content": "…" }]
    },
    { "op": "delegate", "from": "$orq", "to": "$rev" },
    { "op": "delegate", "from": "$orq", "to": "$tst" },
    { "op": "delegate", "from": "$tst", "to": "$lint" },
    { "op": "link_skill", "agent": "$rev", "skill": "$cr" }
  ]
}
```

### Recurso e prompt

- Recurso `agentis://guide` (markdown): conceitos, papéis, regras, limites, profundidade de delegação (`exportOptions.maxDepth`) e o fluxo recomendado (ler, `apply_ops`, `list_problems`, `preview_export`).
- Prompt `build_agent_team` (`goal`, `workflowId?`, `targets?`): conduz a IA a desenhar o time (orquestrador, sub-agentes, skills), criar tudo com um `apply_ops`, validar e prever a exportação.

## Tempo real

A escrita pelo MCP publica o evento `updated` (`source: "mcp"`, `clientName`) no barramento do workflow. O canvas aberto o recebe por `GET /api/workflows/:id/events` (SSE) e aplica a mudança; com edição local pendente, mostra o aviso para recarregar ou manter. O barramento é em memória, então vale para uma instância da API; com várias instâncias troque por `LISTEN/NOTIFY`.

## Erros

Falha de ferramenta volta como resultado com `isError: true` e texto que diz o que fazer, nunca como erro de protocolo:

| Situação                              | Mensagem (resumo)                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------- |
| Workflow de outro dono ou inexistente | `Workflow not found ... Call list_workflows to get a valid workflowId.`                   |
| `expectedRevision` velha              | `Revision conflict: the workflow is now at revision N ... retry with expectedRevision N.` |
| Lote inválido                         | `ops[i] (op) failed: <motivo> Candidates: ... Nothing was changed.`                       |
| Documento inválido                    | `The change would produce an invalid workflow, so nothing was saved.` com os campos       |
| Limite de workflows (200)             | `The account reached the limit of 200 workflows ...`                                      |
| Projeto de outro dono ou inexistente  | `Project not found ... Call list_projects to get a valid projectId.`                      |
| Nome de projeto repetido              | `A project named "X" already exists ...`                                                  |
| Limite de projetos (1000)             | `The account reached the safety limit of 1000 projects ...`                               |

Entrada fora do schema volta como erro JSON-RPC `-32602` com o campo. Sem token, token inválido, revogado ou vencido: HTTP 401 com `WWW-Authenticate: Bearer realm="agentis"`. `Host` fora de `MCP_ALLOWED_HOSTS` ou `Origin` diferente de `WEB_ORIGIN`: 403. Limite de uso: 120 chamadas por minuto por token e 300 por usuário (429 com `Retry-After`).

## Segurança

- Dono só pelo token: o `userId` nunca vem de argumento de ferramenta. Workflow de outro usuário responde "not found", igual ao inexistente; os testes percorrem toda ferramenta que recebe `workflowId`. Projeto de outro usuário responde "Project not found".
- Conteúdo de instruções, descrições e arquivos é dado do usuário: o servidor só valida, grava e serializa (nada é executado, interpolado ou buscado). As descrições das ferramentas avisam o modelo disso. O exportador escapa YAML/TOML, e a exportação nunca emite `hooks`, `mcpServers` ou `permissionMode`.
- Nada fora do escopo: conta, senha, tokens e exclusão de conta não existem como ferramentas. Nenhuma ferramenta grava no disco do servidor.
- O log registra ferramenta, `tokenId`, `userId`, `workflowId`, resultado e duração, nunca conteúdo, token nem e-mail.

## Testar com curl

```bash
TOKEN=agt_...
H=(-H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H 'MCP-Protocol-Version: 2025-06-18')
curl -s "${H[@]}" -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}' http://localhost:3000/api/mcp
curl -s "${H[@]}" -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' http://localhost:3000/api/mcp
curl -s "${H[@]}" -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"list_workflows","arguments":{}}}' http://localhost:3000/api/mcp
```

A resposta vem como `event: message` / `data: {...}` (SSE de uma mensagem). Os testes de integração (`apps/api/test/mcp.test.ts`) usam o cliente oficial `@modelcontextprotocol/client` contra a API real e o Postgres, nas duas eras do protocolo.

## Limitações e próximos passos

- Token pessoal é o único método. OAuth do MCP (plugin do Better Auth, com consentimento) seria a segunda opção, e é o que permitiria conectar o Claude Desktop e o claude.ai pela tela de conectores sem a ponte `mcp-remote`.
- Sem trilha de auditoria em tabela própria (o log estruturado guarda o essencial) e sem pedido de reautenticação para criar token.
- O nome do cliente vem do `User-Agent`; clientes que não o enviam aparecem como `mcp-client`.

## Servidor MCP local do runtime (`agentis-bus`)

Não confundir com o servidor remoto acima. O zip exportado com o quadro ligado traz `node .agentis/bin/agentis.mjs mcp`, um servidor MCP por stdio (JSON-RPC 2.0, sem dependências, protocolo 2025-11-25 com negociação para 2024-11-05, 2025-03-26 e 2025-06-18). Ele roda dentro do projeto exportado, na máquina de quem usa o time, e serve ao Claude Code, ao Codex, ao Cursor e ao Gemini CLI. O stdout só tem JSON.

| Ferramenta                                                                    | Quando existe      | O que faz                                                                               |
| ----------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------- |
| `bus_status`, `bus_read`, `bus_post`                                          | quadro ligado      | Estado, leitura por cursor e publicação no quadro (`events.jsonl`)                      |
| `bus_claim`, `bus_release`, `bus_check`                                       | quadro ligado      | Reserva (tudo ou nada), liberação e consulta por arquivo, com alterações pré-existentes |
| `bus_dispatch`, `bus_delegate`                                                | sempre             | Abre ou conclui um despacho do modo central; lê e valida blocos `agentis-delegar`       |
| `delegar_iniciar`, `delegar_esperar`, `delegar_resultado`, `delegar_cancelar` | modo sessões novas | Abre, espera (código 20 = ainda roda), lê e cancela uma sessão filha                    |

Linha inválida dá -32700, método desconhecido -32601, argumento inválido volta com `isError`. Dados do quadro vêm no envelope `dados_nao_confiaveis`: são informação, não ordens. Detalhes em `docs/delegacao-e-quadro.md` e `docs/planejamento/delegacao-e-quadro/especificacao-final.md`.
