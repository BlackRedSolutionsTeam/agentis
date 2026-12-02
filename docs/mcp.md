# Servidor MCP do Agentis

A API expõe um servidor MCP remoto em `POST /api/mcp` (`MCP_PUBLIC_URL`, padrão `http://localhost:3000/api/mcp`). Ele deixa uma IA (Claude Code, Cursor, Codex, Claude Desktop e outros clientes MCP) ler e montar os workflows do usuário: agentes, skills, ligações e delegação entre agentes (orquestrador, sub-agentes). A IA age em nome do dono do token, só nos workflows dele.

## Como funciona

- Transporte: Streamable HTTP, sem sessão (stateless). Cada requisição é independente; `GET` e `DELETE` em `/api/mcp` respondem 405.
- SDK: `@modelcontextprotocol/server` 2.4.0 (linha estável v2, protocolo 2026-07-28, que atende também clientes da era 2025 por `initialize`). O pacote `@modelcontextprotocol/sdk` 1.x é a linha de manutenção e não implementa a especificação atual. Conferido no npm em 2026-11-30.
- Autenticação: `Authorization: Bearer agt_...` (token pessoal). Cookie de sessão não vale no MCP. Token na URL é recusado.
- Escritas usam as mesmas funções puras de `packages/core` do canvas (`addAgent`, `delegate`, `connect` e as outras) por `applyOps`, dentro de `mutateWorkflow` (transação com `select ... for update`, confere a revisão, valida o documento inteiro, atualiza contagens e miniatura e publica o evento de tempo real depois do commit).
- Código: `apps/api/src/mcp` (rota, servidor, ferramentas, recurso, prompt, `skills/`) e `packages/core/src/commands` (`applyOps`, `opSchema`, referências, posicionamento).

## Criar o token

Na área da conta, página "Conectar IA": escolha nome, escopo e validade; o token aparece uma única vez (guarde-o). Pela API REST (com sessão):

```bash
curl -b cookies.txt -H 'Origin: http://localhost:5173' -H 'Content-Type: application/json' \
  -d '{"name":"Claude Code","scope":"write","expiresInDays":30}' \
  http://localhost:5173/api/mcp-tokens
```

| Escopo  | O que permite                                                                                    |
| ------- | ------------------------------------------------------------------------------------------------ |
| `read`  | As 12 ferramentas de leitura e as 5 da sala ao vivo. As de escrita nem aparecem em `tools/list`. |
| `write` | Tudo (inclui leitura): as 35 ferramentas.                                                        |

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

## Workflows como skills (`/agentis:<nome>`)

O servidor declara a extensão `io.modelcontextprotocol/skills` (SEP-2640, `skills/list`, `skills/get` e `resources/read`). No Claude Code 2.1.332 ou posterior, cada workflow com pelo menos um agente aparece no menu `/` como `<servidor>:<skill>`. Sugestão de nome do servidor: `agentis`.

| Conexão                               | Nome da skill          | Exemplo                       |
| ------------------------------------- | ---------------------- | ----------------------------- |
| Com o cabeçalho `X-Agentis-Project`   | `<workflow>`           | `/agentis:atendimento`        |
| Sem o cabeçalho, workflow num projeto | `<projeto>-<workflow>` | `/agentis:vendas-atendimento` |
| Sem o cabeçalho, workflow sem projeto | `<workflow>`           | `/agentis:triagem`            |

```bash
claude mcp add --transport http --scope user agentis http://localhost:3000/api/mcp \
  --header "Authorization: Bearer $AGENTIS_TOKEN" --header "X-Agentis-Project: vendas"
```

- `X-Agentis-Project` aceita o id do projeto, o nome ou o nome em slug (`vendas-brasil`). Projeto inexistente ou de outra conta responde 404. Com o cabeçalho, só os workflows daquele projeto são listados.
- Nomes: minúsculas, números e hífen, até 64 caracteres (regra das skills). Acento e espaço viram hífen; nome repetido ganha `-2`, `-3` na ordem de criação.
- Conteúdo de cada skill: `SKILL.md` (time, agentes, por onde começar, mapa de delegação, "Plano de execução" com as etapas e `maxConcurrency`, "Parâmetros" quando o workflow tem `inputs` e "Arquivos fora do pacote" quando algum ficou de fora), `agents/<slug>.md` (instruções de cada agente, skills e para quem pode pedir trabalho), `skills/<slug>.md` e os arquivos de apoio em `skills/<slug>/`. A sessão principal assume o agente de entrada e aciona os sub-agentes pela ferramenta Agent; o prompt de cada um vem de UMA chamada `get_agent_bundle` (sem o MCP, do texto do agente e das skills dele). Sub-agente não aciona outro, a sessão principal faz isso em nome dele. Agentes da mesma etapa rodam juntos, no máximo `exportOptions.maxConcurrency` (1 a 16, padrão 3) ao mesmo tempo; os que editam arquivos, um de cada vez. Conta como quem edita só o agente com `Edit`, `MultiEdit` ou `NotebookEdit` na lista `tools` (altera arquivos que já existem); lista vazia, `Bash` e `Write` sozinho (gravar o próprio arquivo de saída) não contam.
- Limites do Claude Code: até 100 skills por servidor (o Agentis lista as 100 primeiras por data de criação, pulando as sem agente; use o cabeçalho para ver outro projeto), 100 KB por arquivo e 400 KB por skill. Arquivo de apoio que não cabe fica fora do pacote (os maiores primeiro, até caber) e o `SKILL.md` lista esses arquivos e manda buscá-los por `get_agent_bundle` (`files`) ou `get_skill`. Só fica fora da lista o workflow sem agente ou cujos textos (sem os arquivos de apoio) ainda passam do limite; isso gera aviso no log da API.
- `list_workflows` e `get_workflow` dizem, para a conexão atual, o nome da skill (`skillName`, `null` se o cabeçalho de projeto deixa o workflow de fora), se ela está publicada (`skillPublished`) e o motivo ou os arquivos deixados de fora (`skillNote`). O cálculo é o mesmo do catálogo (`apps/api/src/mcp/skills/catalog.ts`).
- O servidor não guarda sessão, então não avisa quando a lista muda. As respostas trazem `ttlMs` de 60 s (`cacheScope: private`); para forçar, reconecte em `/mcp`.
- Cópias vinculadas da comunidade aparecem como qualquer workflow com agente, e ao serem lidas recebem a atualização do original (RN-50). Elas são só leitura: qualquer escrita pelo MCP responde `workflow_linked`.
- Vale para os escopos `read` e `write`. Comandos `!` e referências `@` de skills vindas de MCP não rodam no Claude Code.
- Disponibilidade do recurso no Claude Code (beta): não funciona em `claude -p`, no Agent SDK nem em sessões na nuvem; nos planos Team e Enterprise depende de a organização ligar "Skills over MCP".
- Código: `packages/core/src/team-skill` (nomes e arquivos, puro) e `apps/api/src/mcp/skills` (catálogo por requisição e cabeçalho do projeto).

## Ferramentas

Nomes em `snake_case`, descrições em inglês escritas para o modelo, entradas validadas com zod, saída em `structuredContent` enxuto mais uma linha de resumo. Itens de workflow (`agent`, `skill`, `from`, `to`) aceitam id, slug ou nome exato; nome repetido dá erro com a lista de slugs. Toda escrita aceita `expectedRevision` (opcional) e devolve a nova `revision`.

### Leitura (escopo `read`)

| Ferramenta              | Entrada                                                                                                                                                                           | Saída                                                                                                                                                                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_workflows`        | `query?`, `sort?`, `order?`, `limit?` ≤ 50, `offset?`, `projectId?` (id ou `"none"`)                                                                                              | `{ items: [{ id, name, description, counts, revision, updatedAt, lastEditSource, project: { id, name } \| null, community, skillName, skillPublished, skillNote }], total }`                                                 |
| `get_workflow`          | `workflowId`                                                                                                                                                                      | Metadados, `project`, `community`, `skillName`, `skillPublished`, `skillNote`, contagens e resumo de problemas                                                                                                               |
| `get_workflow_graph`    | `workflowId`, `include?: ["instructions","positions"]`                                                                                                                            | `{ name, revision, agents: [{ id, slug, name, role, description, model, color, icon, tools, skills, delegatesTo, delegateSteps?, calledBy }], skills: [{ id, slug, name, description, files, usedBy }] }`                    |
| `get_agent`             | `workflowId`, `agent`, `fields?` (`["instructions","description"]`)                                                                                                               | Agente completo, com instruções (só os campos de `fields`, quando vier)                                                                                                                                                      |
| `get_skill`             | `workflowId`, `skill`, `files?` (`"all"`, `"index"`, `"none"` ou caminhos), `fields?`                                                                                             | Skill com `fileContents` e `missingFiles?`. Sem `files`: `"all"` se os arquivos somam até 20 mil caracteres, senão `"index"`. Conteúdo até cerca de 100 mil caracteres no total                                              |
| `get_agent_bundle`      | `workflowId`, `agent`, `files?` (`"index"` padrão, `"all"`, `"none"` ou caminhos `skill/caminho`), `runId?` (acrescenta a seção "Progresso ao vivo"), `vars?` (troca `{{chave}}`) | `{ revision, agent, skills: [{ slug, name, description, instructions, files }], missingFiles, prompt, chars }`; `prompt` é o texto pronto para o sub-agente                                                                  |
| `create_skill_download` | `workflowId`, `skill` ou `agent`                                                                                                                                                  | `{ downloadUrl, expiresAt, command, skills, files }`; link de uso único para um `.tar` com as skills                                                                                                                         |
| `get_run_plan`          | `workflowId`                                                                                                                                                                      | `{ revision, entry, entries, maxConcurrency, delegationMode, inputs, stages: [{ step, agents }], onDemand, nested, markdown }`                                                                                               |
| `list_revisions`        | `workflowId`, `limit?` ≤ 30                                                                                                                                                       | `{ revision, items: [{ revision, createdAt, source, clientName, summary }] }`, da mais nova para a mais antiga                                                                                                               |
| `diff_revisions`        | `workflowId`, `from`, `to?` (padrão: a atual)                                                                                                                                     | `{ from, to, summary, diff }` (`diffWorkspaces` do core: campos do workflow, agentes, skills e arquivos, ligações, delegações e etapas)                                                                                      |
| `search_workflow`       | `workflowId`, `text` (1 a 200), `caseSensitive?`, `limit?` ≤ 500 (padrão 100), `scope?: { kind?, slug?, field? }`                                                                 | `{ revision, total, truncated, matches: [{ kind, id, slug, name, field, path?, line, text }] }`; `field` é `name`, `slug`, `description`, `instructions` ou `file`; `text` é a linha (até 240 caracteres em volta do trecho) |
| `list_problems`         | `workflowId`                                                                                                                                                                      | `{ errors, warnings, issues, omitted, revision, delegationDepth: { maxChain, longestChain, cycles } }`                                                                                                                       |
| `list_projects`         |                                                                                                                                                                                   | `{ items: [{ id, name, color, workflowCount }], unassignedCount }` na ordem do painel                                                                                                                                        |

`community` segue o `WorkflowSummary` da API: `null`, `{ kind: "source", listingId, shared }` ou `{ kind: "copy", listingId, following }`. Não há ferramentas de comunidade (compartilhar, importar e desvincular são pela tela). `lastEditSource` também pode ser `community`.

`role` é derivado das delegações: `orchestrator` (delega e ninguém o aciona), `subagent` (acionado por outro agente, pode delegar também) ou `agent` (sem delegação). `maxChain` é a profundidade máxima do workflow (`exportOptions.maxDepth`, 2 a 10, padrão 5); acima dela nada é bloqueado e `list_problems` avisa com `delegation-cut`. Ciclo é só informativo.

### Escrita (escopo `write`)

| Ferramenta                                     | Entrada                                                                                      | Saída                                                                                                                                                                                                                   |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create_workflow`                              | `name`, `description?`, `projectId?`                                                         | `{ workflow }`                                                                                                                                                                                                          |
| `rename_workflow`                              | `workflowId`, `name?`, `description?`, `expectedRevision?`                                   | `{ workflow }`                                                                                                                                                                                                          |
| `duplicate_workflow`                           | `workflowId`, `name?`, `projectId?`                                                          | `{ workflow }`                                                                                                                                                                                                          |
| `delete_workflow`                              | `workflowId`, `confirmName` (nome exato)                                                     | `{ deleted, restorableUntil }`                                                                                                                                                                                          |
| `create_agent`, `update_agent`, `delete_agent` | campos do agente; `agent` + `set?`/`edits?`; `agent`                                         | `{ agent?, revision, notes }`                                                                                                                                                                                           |
| `create_skill`, `update_skill`, `delete_skill` | campos da skill + `files?`; `skill` + `set?`/`upsertFiles?`/`removeFiles?`/`edits?`; `skill` | `{ skill?, revision, notes }`                                                                                                                                                                                           |
| `create_file_upload`                           | `workflowId`, `skill`, `path` ou `paths[]` (1 a 20; exatamente um dos dois)                  | Com `path`: `{ uploadUrl, method: "PUT", command, expiresAt, maxChars, skill: { id, slug }, path, replaces }`; com `paths`: `{ method, expiresAt, maxChars, skill, uploads: [{ path, uploadUrl, command, replaces }] }` |
| `link_skill`, `unlink_skill`                   | `workflowId`, `agent`, `skill`                                                               | `{ revision, notes }`                                                                                                                                                                                                   |
| `add_delegation`, `remove_delegation`          | `workflowId`, `from`, `to`, `step?` (só add: 1 a 20 ou `null`)                               | `{ revision, notes, warnings }`                                                                                                                                                                                         |
| `apply_ops`                                    | `workflowId`, `ops[]` ≤ 200, `expectedRevision?`, `autoLayout?` (padrão `true`), `dryRun?`   | `{ revision, applied, created, notes, counts, problems, laidOut }`; com `dryRun`: também `{ dryRun, ok, errors: [{ index, op, code, message, candidates? }] }`                                                          |
| `restore_revision`                             | `workflowId`, `revision`, `expectedRevision?`                                                | `{ revision, restoredFrom, summary }`                                                                                                                                                                                   |
| `organize_layout`                              | `workflowId`, `scope?: "unplaced" \| "all"`                                                  | `{ revision, moved }`                                                                                                                                                                                                   |
| `create_project`                               | `name`, `color?`                                                                             | `{ project }`                                                                                                                                                                                                           |
| `update_project`                               | `projectId`, `name?`, `color?`, `after?` (id ou `null` = primeiro)                           | `{ project }`                                                                                                                                                                                                           |
| `move_workflow`                                | `workflowIds[]` (1 a 100), `projectId` ou `null` (sem projeto)                               | `{ moved }`                                                                                                                                                                                                             |

`update_workflow` (operação do `apply_ops`) aceita `set.exportOptions` parcial (`maxDepth` de 2 a 10, padrão 5, usado no aviso `delegation-cut`; `maxConcurrency` de 1 a 16, padrão 3, quantos agentes da mesma etapa a skill roda ao mesmo tempo; `delegationMode`, que desliga o aviso `nested-delegation` em `sessions`) e `set.inputs` (lista inteira, até 20 parâmetros `{ name, description, required, example }` da skill, `/agentis:<nome> --<input>=<valor>`; `[]` limpa). Valor fora da faixa é erro.

`list_problems` traz também os avisos `nested-delegation` (sub-agente que delega: no Claude Code ele não dispara outro agente; mova a delegação para o orquestrador com `step`), `fan-in-conclusion` (agente chamado por 3 ou mais sub-agentes), `large-reference` (arquivo de apoio com mais de 40 mil caracteres numa skill ligada a 3 ou mais agentes) e `heavy-agent-prompt` (instruções do agente e das skills dele acima de 60 mil caracteres).

Projetos (RN-43 a RN-47): `create_workflow` e `duplicate_workflow` aceitam `projectId` (duplicar sem ele mantém o projeto do original). `move_workflow` é tudo ou nada e não muda `revision`, `updatedAt` nem o documento. Não há ferramenta para excluir projeto: isso fica com a pessoa, no app. Antes de criar um workflow, se o usuário citar um cliente ou tema, o guia manda listar os projetos (`list_projects`) e perguntar ou usar o projeto.

`delete_workflow` marca o workflow como excluído; o app o restaura em até 1 hora (não há restauração pelo MCP). Repetir uma ligação ou delegação que já existe é um no-op com nota; auto-delegação é recusada; ciclo é permitido e volta em `warnings`.

### Edições parciais (`edits`)

`update_agent` e `update_skill` (ferramentas e operações do `apply_ops`) aceitam `edits` (até 50): `{ oldText, newText, field? }` no agente e `{ oldText, newText, field?, path? }` na skill. `field` é `instructions` (padrão) ou `description`; `path` aponta um arquivo de apoio da skill e vale no lugar de `field`. `oldText` precisa aparecer exatamente uma vez no alvo, senão a operação falha com `edit-not-found` ou `edit-ambiguous` (`edits[i]: "oldText" occurs 2 times ...`) e nada é gravado. As edições rodam em ordem, depois de `set` (e, na skill, de `removeFiles` e `upsertFiles`). Regra pura em `packages/core/src/commands/textEdits.ts`.

### Busca (`search_workflow`)

Procura o texto linha a linha (não atravessa quebra de linha) em nome, slug, descrição e instruções de agentes e skills e nos arquivos de apoio. Sem distinção de maiúsculas por padrão. `total` conta todas as linhas; `truncated` diz se o `limit` cortou. Regra pura em `packages/core/src/searchWorkspace.ts`.

### Envio de arquivo do disco (`create_file_upload`)

A ferramenta confere workflow (dono, cópia vinculada), skill, caminho e o limite de 20 arquivos, grava um bilhete em `mcp_uploads` e devolve `uploadUrl` (`<MCP_PUBLIC_URL sem /mcp>/uploads/agu_...`) e o comando `curl` pronto. A IA roda o `PUT` com o arquivo cru no corpo (`PUT /api/uploads/:secret`, ver `docs/api.md`). O bilhete vale uma vez, por 15 minutos, só com o token de escrita que o criou ainda ativo, e no máximo 50 abertos por token. A gravação passa por `applyOps` (`update_skill` com `upsertFiles`) em `mutateWorkflow`, com `source: "mcp"`, então aparece ao vivo no canvas. Não há `fromUrl`: o servidor nunca baixa conteúdo de URL (SSRF).

### Parâmetros no prompt (`get_agent_bundle` com `vars`)

`vars` (opcional): objeto `{ chave: valor }`, até 30 chaves (`^[A-Za-z][A-Za-z0-9_-]{0,39}$`), valor até 2000 caracteres. No `prompt`, cada `{{chave}}` (com ou sem espaços dentro das chaves) é trocado pelo valor nas instruções do agente, nas instruções das skills e no conteúdo dos arquivos incluídos, e o prompt termina com a seção "## Parâmetros desta execução". `agent.instructions` e `skills[].instructions` voltam sem troca. A resposta traz sempre `unresolvedVars` (placeholders que sobraram) e `missingInputs` (inputs obrigatórios sem valor), só como aviso. Sem `vars`, o prompt não muda.

### Arquivos da skill no disco (`create_skill_download`)

Leitura (funciona com token de leitura). Entrada: `{ workflowId, skill }` ou `{ workflowId, agent }`, exatamente um dos dois; com `agent`, todas as skills ligadas a ele (agente sem skills dá erro). Saída: `{ downloadUrl, expiresAt, command, skills, files: [{ path, bytes }] }`. O link é de uso único, vale 15 minutos, não pede login e exige que o token que o criou siga ativo; bilhete em `mcp_downloads` (hash sha256 do segredo `agd_...`, no máximo 50 links abertos por token). O `.tar` (ustar) é montado na hora do download com o estado atual: `<skill-slug>/SKILL.md` (frontmatter `name` e `description`, depois o corpo) e `<skill-slug>/<arquivo de apoio>`; `.sh`, `.py`, `.js`, `.ts`, `.rb`, `.pl` ou arquivos sob `scripts/` saem com modo 0755, os demais 0644. `command`: `mkdir -p .claude/agentis-skills && curl -sSf '<url>' | tar -x -C .claude/agentis-skills`; troque o diretório.

### `apply_ops`: um fluxo inteiro numa chamada

Todo ou nada: se uma operação falha, o erro diz o índice (`ops[2] (delegate) failed: ...`, com candidatos) e nada é gravado. Com `dryRun: true` nada é gravado e o lote roda inteiro (`checkOps` do core): a operação que falha é pulada, o estado segue e a resposta traz todos os erros de uma vez, mais os problemas que o workflow teria. Dentro do lote, um slug renomeado por operação anterior ainda resolve (com nota) e `unlink_skill`/`undelegate` de algo apagado antes no mesmo lote vira no-op com nota. Operações: `create_agent`, `update_agent`, `delete_agent`, `create_skill`, `update_skill`, `delete_skill`, `link_skill`, `unlink_skill`, `delegate`, `undelegate`, `update_workflow`. Um item criado com `"ref": "orq"` é citado depois como `"$orq"`. Nós sem `position` são organizados em camadas (orquestrador, sub-agentes, skills) à direita do que já existe; `autoLayout: false` desliga isso.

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

- Recurso `agentis://guide` (markdown): conceitos, papéis, regras, limites, profundidade de delegação (`exportOptions.maxDepth`), como o time roda (`delegationMode`, `maxConcurrency`, `inputs`, `get_run_plan`, `get_agent_bundle`, aviso `nested-delegation`), a sala ao vivo (o orquestrador relata por todos os sub-agentes, `live_report_batch`, `metrics`, `get_run_report`), o histórico de revisões e o fluxo recomendado (ler, `apply_ops`, `list_problems`). Diz também que cada workflow vira a skill `/agentis:<nome>` (ver "Workflows como skills").
- Prompt `build_agent_team` (`goal`, `workflowId?`): conduz a IA a desenhar o time (orquestrador, sub-agentes, skills), criar tudo com um `apply_ops` e validar com `list_problems`.

## Sala ao vivo (`live_*`)

A página **Ao vivo** do app (`/app/ao-vivo`) mostra em tempo real o trabalho que a IA está fazendo: quais agentes estão acionados, o que cada um faz, o progresso e um diário com cada passo. A IA "fala" com o Agentis por três ferramentas, disponíveis nos escopos `read` e `write` (não mudam workflows):

| Ferramenta          | Entrada                                                                                                                                                                                                                 | Saída                                                                                                                  |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `live_start`        | `title`, `goal?`, `workflowId?`                                                                                                                                                                                         | `{ runId, status, progress, agents: [{ key, name, status }] }`                                                         |
| `live_report`       | `runId`, `agent?` (slug ou nome), `status?` (`working`, `waiting`, `done`, `failed`), `task?`, `progress?` (0 a 100), `metrics?`, `agents?` (lista de `{ agent, status?, task?, progress?, note?, metrics? }`), `note?` | o mesmo formato                                                                                                        |
| `live_report_batch` | `runId`, `reports[]` (`{ agent, status?, task?, progress?, metrics? }`), `note?`                                                                                                                                        | o mesmo formato                                                                                                        |
| `live_finish`       | `runId`, `status` (`done`, `failed`, `cancelled`), `summary?`                                                                                                                                                           | o mesmo formato                                                                                                        |
| `get_run_report`    | `runId`                                                                                                                                                                                                                 | `liveRunReport` do core: duração da execução, de cada agente (com `waitMs`) e de cada etapa, `criticalPath` e `totals` |

- Com `workflowId`, a execução já nasce com o time do workflow (slugs, cores, ícones, papéis e delegações) e `live_report` só aceita agentes desse time (erro com os slugs válidos). Sem `workflowId`, cada agente relatado entra na hora.
- `metrics` (`durationMs`, `tokensIn`, `tokensOut`, `toolCalls`, inteiros ≥ 0) vai ao fechar o agente, quando a IA sabe; o último valor de cada campo vence. Cada agente tem também `step`, a etapa dele na delegação do orquestrador de entrada.
- Instâncias: duas cópias do mesmo agente rodando juntas (dois juízes do mesmo PR) são relatadas como `<slug>#<n>`, n de 2 a 99 (`<slug>#1` é o próprio agente). O primeiro relato cria a instância ao lado do agente, com cor, ícone, papel, etapa e origens de delegação dele (`instanceOf` no contrato); ela conta no limite de 40 agentes, tem barra e métricas próprias e entra no caminho crítico. O nome também resolve (`"Juiz #2"`). Slug inventado continua recusado com sugestão. Partes em sequência do mesmo agente ficam no próprio slug.
- `live_report_batch` é o jeito curto de relatar uma rodada: `reports: [...]`, em ordem e tudo ou nada. O orquestrador relata o início e o fim de todos os sub-agentes que dispara. Com o `runId` no `get_agent_bundle`, o prompt do sub-agente termina com a seção "Progresso ao vivo" e ele relata o próprio andamento.
- Progresso a cada arquivo ou item: o orquestrador pede no prompt de cada sub-agente que ele conte os arquivos ou itens no começo e chame `live_report` depois de CADA um que ler, revisar ou alterar, com `progress` = feitos ÷ total × 100 e `task` dizendo onde está ("Revisando 21 de 52: src/app.ts"). O orquestrador faz o mesmo com o próprio trabalho. Quando um agente sai de 20% ou menos direto para o fim, ou começa sem `progress`, o `live_report` e o `live_report_batch` respondem com um lembrete para relatar aos poucos.
- `agents` relata vários agentes numa chamada (uma rodada em paralelo), em ordem e tudo ou nada: um agente desconhecido recusa o lote inteiro. Não combina com `agent`; `note` junto vira uma nota no fim. Cada item gera uma entrada no diário.
- `note` sem agente só escreve no diário e não muda nenhum agente. A resposta lembra quais agentes ainda não terminaram e pede o relato por `agents`.
- Agente desconhecido: o erro traz os slugs válidos e, quando um só agente bate com as palavras do nome enviado (ignorando números e "parte"), sugere esse slug (`estilo-1` sugere `revisor-de-estilo`). Trabalho dividido em partes é relatado no slug do próprio agente.
- Cada agente da execução leva `position` (a posição do nó no canvas, `null` em agente que entrou na hora). Com todas as posições, a página monta o palco no desenho do usuário (escala 0,55, centro do card) e move a câmera para enquadrar os agentes `working` ou `waiting`; sem nenhum ativo, enquadra o time todo. Faltando alguma posição, usa colunas por profundidade de delegação. Código em `apps/web/src/features/live/stageLayout.ts` (`worldLayout`, `cameraFor`).
- O `SKILL.md` de cada workflow (`/agentis:<nome>`) traz a seção "Painel ao vivo", que pede à IA para abrir, relatar e concluir a execução com o `workflowId` do time. Se as ferramentas não existirem ou falharem, a IA segue o trabalho sem elas.
- Regras e limites em RN-54. Código: `packages/core/src/live` (regras puras), `apps/api/src/live` (hub em memória, demonstração, rotas e SSE), `apps/api/src/mcp/tools/live.ts` e `apps/web/src/features/live`.

## Histórico de revisões

Toda gravação (criação, edição no app, escrita pelo MCP, envio de arquivo, importação e sincronização da comunidade) grava na mesma transação uma linha em `workflow_revisions` com o documento, a origem, o cliente e um resumo (`apply_ops: 3 update_agent, 2 delete_agent`, `delete_agent relator`, `Edição no app`). Ficam as 30 últimas por workflow.

- `list_revisions` lista o histórico; `diff_revisions` compara duas revisões (ou uma com a atual) por `diffWorkspaces` e `summarizeDiff` do core; `restore_revision` grava uma revisão nova igual à antiga (mesmo id de workflow, resumo `restore of revision N`) e aceita `expectedRevision`.
- Revisão fora da retenção responde `Revision N is not kept ... Call list_revisions`. Workflow de outra conta responde `Workflow not found`, como nas demais ferramentas.
- Código: `apps/api/src/workflows/revisions.ts` (repositório) e `apps/api/src/mcp/tools/revisions.ts`.

## Tempo real

A escrita pelo MCP publica o evento `updated` (`source: "mcp"`, `clientName`) no barramento do workflow. O canvas aberto o recebe por `GET /api/workflows/:id/events` (SSE) e aplica a mudança; com edição local pendente, mostra o aviso para recarregar ou manter. O barramento é em memória, então vale para uma instância da API; com várias instâncias troque por `LISTEN/NOTIFY`.

## Erros

Falha de ferramenta volta como resultado com `isError: true` e texto que diz o que fazer, nunca como erro de protocolo:

| Situação                              | Mensagem (resumo)                                                                                                                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Workflow de outro dono ou inexistente | `Workflow not found ... Call list_workflows to get a valid workflowId.`                                                                                                                                            |
| `expectedRevision` velha              | `Revision conflict: the workflow is now at revision N ... retry with expectedRevision N.`                                                                                                                          |
| Lote inválido                         | `ops[i] (op) failed: <motivo> Candidates: ... Nothing was changed.`                                                                                                                                                |
| Documento inválido                    | `The change would produce an invalid workflow, so nothing was saved.` com os campos                                                                                                                                |
| Limite de workflows (200)             | `The account reached the limit of 200 workflows ...`                                                                                                                                                               |
| Projeto de outro dono ou inexistente  | `Project not found ... Call list_projects to get a valid projectId.`                                                                                                                                               |
| Nome de projeto repetido              | `A project named "X" already exists ...`                                                                                                                                                                           |
| Limite de projetos (1000)             | `The account reached the safety limit of 1000 projects ...`                                                                                                                                                        |
| Escrita em cópia vinculada            | `This workflow is a linked copy from the Agentis community: it is read-only ...` (`workflow_linked`; nada é alterado; use `duplicate_workflow` para uma cópia editável ou peça ao usuário para desvincular no app) |

Entrada fora do schema volta como erro JSON-RPC `-32602` com o campo. Sem token, token inválido, revogado ou vencido: HTTP 401 com `WWW-Authenticate: Bearer realm="agentis"`. `Host` fora de `MCP_ALLOWED_HOSTS` ou `Origin` diferente de `WEB_ORIGIN`: 403. Limite de uso: 120 chamadas por minuto por token e 300 por usuário (429 com `Retry-After`).

## Segurança

- Dono só pelo token: o `userId` nunca vem de argumento de ferramenta. Workflow de outro usuário responde "not found", igual ao inexistente; os testes percorrem toda ferramenta que recebe `workflowId`. Projeto de outro usuário responde "Project not found".
- Conteúdo de instruções, descrições e arquivos é dado do usuário: o servidor só valida, grava e serializa (nada é executado, interpolado ou buscado). As descrições das ferramentas avisam o modelo disso.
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
- O histórico de revisões guarda o documento e o resumo de cada gravação, mas não é trilha de auditoria completa (o log estruturado guarda o resto) e não há pedido de reautenticação para criar token.
- O nome do cliente vem do `User-Agent`; clientes que não o enviam aparecem como `mcp-client`.
