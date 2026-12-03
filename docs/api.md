# API do Agentis

Contrato da API (`apps/api`, Hono + Better Auth + Drizzle + Postgres). É o que o `apps/web` consome. Prefixo `/api`. Em dev o Vite faz proxy de `/api` para `http://127.0.0.1:3000` sem trocar o `Host` nem o `Origin`, então cookie e checagem de origem funcionam como same-site.

Os schemas de resposta estão em `packages/core/src/contract` (`@agentis/core/contract`), usados pelo web e conferidos contra a API real em `apps/api/test/contract.test.ts`. Os schemas de entrada (corpo e query) e os tipos auxiliares estão em `apps/api/src/contract/index.ts`.

## Regras gerais

- Respostas em JSON. Erros em `application/problem+json` (RFC 9457), sempre com `requestId` (também no cabeçalho `X-Request-Id`).
- Cookie de sessão `agentis.session_token` (HttpOnly, SameSite=Lax; `Secure` e prefixo `__Secure-` quando a base é https). Use `credentials: 'same-origin'` (padrão do fetch no mesmo domínio).
- Toda escrita (`POST`, `PUT`, `PATCH`, `DELETE`) em `/api/auth`, `/api/workflows`, `/api/projects`, `/api/community` e `/api/mcp-tokens` confere `Origin` (precisa ser `WEB_ORIGIN`) e `Sec-Fetch-Site` (precisa ser `same-origin` ou `none`), senão 403 `forbidden_origin`. O corpo, se existir, precisa ser `Content-Type: application/json`, senão 415 `unsupported_media_type`. Não existe CORS.
- Recurso de outro usuário responde 404, igual a recurso inexistente.
- Rotas fora de `/api/config`, `/api/health` e `/api/auth/*` exigem sessão: sem ela, 401 `unauthorized`.
- Datas em ISO 8601 UTC. Ids de workflow, de projeto e de token são UUID.
- Cabeçalho opcional `X-Agentis-Client: <id da aba>` (até 100 caracteres) nas escritas de workflow: volta no evento em tempo real para a aba ignorar a própria alteração.

## Formato de erro

```json
{
  "type": "urn:agentis:problem:revision_conflict",
  "title": "Conflito de revisão",
  "status": 409,
  "detail": "O workflow foi alterado em outro lugar. Recarregue antes de salvar.",
  "code": "revision_conflict",
  "requestId": "963caaad-ee11-462a-8b39-d1842c5aae9a",
  "current": { "revision": 2, "updatedAt": "2026-11-30T20:54:53.605Z", "lastEditSource": "web" }
}
```

`errors` (422) traz `[{ "field", "code", "message" }]` com mensagem em português. `current` só vem no 409 de revisão.

| Status | `code`                   | Quando                                                                                                                                      |
| ------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 401    | `unauthorized`           | sem sessão (ou sem token válido no MCP)                                                                                                     |
| 403    | `forbidden_origin`       | `Origin` ou `Sec-Fetch-Site` fora do permitido                                                                                              |
| 403    | `insufficient_scope`     | token MCP só leitura tentando escrever                                                                                                      |
| 404    | `not_found`              | não existe, é de outro dono ou já foi excluído                                                                                              |
| 409    | `revision_conflict`      | `revision` enviada não é a atual                                                                                                            |
| 409    | `workflow_limit`         | 200 workflows ativos                                                                                                                        |
| 409    | `token_limit`            | 20 tokens MCP ativos                                                                                                                        |
| 409    | `project_name_taken`     | já existe projeto ativo do usuário com o mesmo nome (sem diferenciar maiúsculas nem acentos), ao criar, renomear ou restaurar               |
| 409    | `project_limit`          | 1.000 projetos ativos (trava contra abuso, `LIMITS.projects`)                                                                               |
| 409    | `workflow_linked`        | o workflow é cópia vinculada da comunidade (só leitura): salvar, editar e renomear são barrados; também ao compartilhar uma cópia vinculada |
| 409    | `already_imported`       | já existe cópia vinculada ativa daquela listagem; traz `workflowId` com o id da cópia                                                       |
| 409    | `own_listing`            | importar ou dar estrela no próprio workflow compartilhado                                                                                   |
| 413    | `storage_quota`          | a soma dos documentos ativos do usuário passaria de 100 MB (criar, duplicar, restaurar ou salvar um documento maior)                        |
| 413    | `document_too_large`     | corpo acima do limite (20 MB + 64 KB nas rotas de documento, 64 KB nas outras) ou documento maior que 20 MB                                 |
| 415    | `unsupported_media_type` | corpo que não é JSON                                                                                                                        |
| 422    | `listing_empty`          | compartilhar workflow sem nenhum agente                                                                                                     |
| 422    | `validation_failed`      | entrada fora do schema (com `errors` por campo)                                                                                             |
| 422    | `invalid_document`       | documento do workflow fora do schema do documento (`@agentis/core/agent-file`) ou com integridade quebrada (com `errors`)                   |
| 422    | `document_id_mismatch`   | `document.id` diferente do id da rota                                                                                                       |
| 429    | `rate_limited`           | limite de uso; sempre com `Retry-After` (segundos)                                                                                          |
| 500    | `internal`               | só `requestId`; o detalhe fica no log                                                                                                       |

Os erros das rotas `/api/auth/*` vêm no formato do Better Auth (`{ "message", "code" }`), exceto 429, que também leva `Retry-After`.

## Configuração pública

`GET /api/config` (sem sessão)

```json
{
  "providers": { "google": false, "github": false },
  "mcpUrl": "http://localhost:3000/api/mcp",
  "limits": { "storageBytesPerUser": 104857600, "workflowsPerUser": 200 },
  "emailVerificationRequired": true,
  "password": { "minLength": 8, "maxLength": 128 },
  "captchaSiteKey": null
}
```

Google e GitHub só ficam `true` quando `*_CLIENT_ID` e `*_CLIENT_SECRET` do provedor estão no `.env`. Esconda o botão (ou desative com dica) quando for `false`. A política de senha vem daqui; não fixe os números na tela.

`captchaSiteKey` é a chave pública do Cloudflare Turnstile, ou `null` quando o captcha está desligado. Ligado, `POST /api/auth/sign-in/email`, `/api/auth/sign-up/email` e `/api/auth/request-password-reset` exigem o token do widget no cabeçalho `x-captcha-response` (uso único). Sem o cabeçalho a resposta é 400 com `code: "MISSING_RESPONSE"`; token recusado, 403 com `code: "VERIFICATION_FAILED"`.

`GET /api/health` devolve `{ "status": "ok", "version": "0.1.0" }`.

## Conta (Better Auth, `/api/auth/*`)

Use o cliente `better-auth/react` com `baseURL` na origem da página. Rotas usadas:

| Ação                 | Rota                                     | Corpo                                                         | Observações                                                                                                                                               |
| -------------------- | ---------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cadastro             | `POST /api/auth/sign-up/email`           | `{ name, email, password }`                                   | Senha de 8 a 128 caracteres. Responde 200 igual para e-mail novo e já existente (o dono do e-mail recebe um aviso). Manda e-mail de verificação.          |
| Login                | `POST /api/auth/sign-in/email`           | `{ email, password }`                                         | 403 `EMAIL_NOT_VERIFIED` se ainda não verificou; 401 para credencial errada.                                                                              |
| Login social         | `POST /api/auth/sign-in/social`          | `{ provider: "google" \| "github", callbackURL }`             | Só com chaves no `.env`.                                                                                                                                  |
| Sessão               | `GET /api/auth/get-session`              |                                                               | `null` sem sessão.                                                                                                                                        |
| Sair                 | `POST /api/auth/sign-out`                | `{}`                                                          | Invalida a sessão no servidor.                                                                                                                            |
| Verificar e-mail     | `GET /api/auth/verify-email?token=...`   |                                                               | O link do e-mail aponta para `WEB_ORIGIN/verificar-email?token=...`; a tela lê o token e chama esta rota. Já abre a sessão (cookie). O token vale 1 hora. |
| Reenviar verificação | `POST /api/auth/send-verification-email` | `{ email }`                                                   |                                                                                                                                                           |
| Esqueci a senha      | `POST /api/auth/request-password-reset`  | `{ email }`                                                   | Resposta igual exista ou não o e-mail.                                                                                                                    |
| Redefinir senha      | `POST /api/auth/reset-password`          | `{ newPassword, token }`                                      | O link aponta para `WEB_ORIGIN/redefinir-senha?token=...`. Vale 30 minutos, uma vez. Não abre sessão e derruba as sessões existentes.                     |
| Trocar senha         | `POST /api/auth/change-password`         | `{ currentPassword, newPassword, revokeOtherSessions: true }` | Revoga também os tokens MCP.                                                                                                                              |
| Nome e avatar        | `POST /api/auth/update-user`             | `{ name?, image? }`                                           | Sem upload: `image` é URL (foto do Google/GitHub) ou nada; a tela mostra iniciais.                                                                        |
| Contas ligadas       | `GET /api/auth/list-accounts`            |                                                               |                                                                                                                                                           |
| Ligar provedor       | `POST /api/auth/link-social`             | `{ provider, callbackURL }`                                   |                                                                                                                                                           |
| Desligar provedor    | `POST /api/auth/unlink-account`          | `{ providerId }`                                              | O último método de login não pode ser removido.                                                                                                           |
| Excluir conta        | `POST /api/auth/delete-user`             | `{ password }`                                                | Em dois passos: pedir (valida a senha e manda o e-mail) e confirmar.                                                                                      |
| Confirmar exclusão   | `POST /api/auth/delete-user`             | `{ token }`                                                   | O link do e-mail aponta para `WEB_ORIGIN/app/conta?excluir=<token>`. Apaga a conta, as sessões, os workflows e os tokens (cascade).                       |

Em dev o e-mail é de mentira: o link sai no console da API, depois de `[dev-mail] Link:`. A troca por um provedor real é só implementar a interface `Mailer` (`apps/api/src/mail/mailer.ts`).

## Workflows

`WorkflowSummary`:

```json
{
  "id": "c212eed6-bc65-4d42-8145-90762bcde3ac",
  "name": "Meu primeiro fluxo",
  "description": "",
  "agentCount": 4,
  "skillCount": 6,
  "linkCount": 8,
  "delegationCount": 3,
  "revision": 1,
  "createdAt": "2026-11-30T20:54:12.755Z",
  "updatedAt": "2026-11-30T20:54:12.755Z",
  "lastEditSource": "web",
  "thumbnail": {
    "nodes": [{ "x": 0, "y": 480, "kind": "agent" }],
    "edges": [{ "from": 0, "to": 5, "kind": "skill" }]
  },
  "projectId": "6f1c2d3e-0000-7000-8000-000000000000",
  "community": null
}
```

`thumbnail` é `null` quando o workflow está vazio. Os nós vêm com `x` e `y` em 0 a 1000 (proporção mantida, centralizado), no máximo 80 nós e 160 arestas; `from` e `to` são índices em `nodes`; `kind` da aresta é `skill` ou `delegation`. `lastEditSource` é `web`, `mcp`, `import` ou `community`. `import` aparece em linhas antigas (importação de `.agent`) e nas cópias recém-importadas da comunidade; `community` marca a atualização que a cópia recebeu do original (RN-50). `projectId` é o projeto do workflow ou `null` ("Sem projeto"); workflow de projeto excluído (ainda restaurável) é lido como `null`. `community` é sempre enviado: `null` (workflow comum), `{ "kind": "source", "listingId", "shared" }` (o workflow tem listagem na comunidade, `shared` diz se está liberada) ou `{ "kind": "copy", "listingId", "following" }` (cópia vinculada, só leitura; `following` é `true` enquanto a listagem está ligada e o original existe, e `false` quando está congelada). Cópia desvinculada volta a `null`.

Sincronização por puxada (RN-50): ao listar, abrir (`GET /api/workflows/:id`), consultar `/head`, duplicar ou ler pelo MCP, o servidor atualiza as cópias vinculadas cuja listagem está ligada e cujo original tem revisão maior. A cópia recebe documento, nome e descrição, a `revision` sobe 1, `lastEditSource` vira `community` e o evento `updated` sai no SSE. A sincronização não consulta a cota de armazenamento.

Trava de cópia vinculada: `PUT /api/workflows/:id` e `PATCH` com `name` ou `description` respondem 409 `workflow_linked` (como as escritas do MCP). Mover de projeto, duplicar (a duplicata é comum) e excluir continuam valendo. Para editar, use `POST /api/workflows/:id/detach`.

Histórico: toda gravação do documento (criação, `PUT`, `PATCH` de nome ou descrição, escrita pelo MCP, envio de arquivo, importação e sincronização da comunidade) grava, na mesma transação, uma linha em `workflow_revisions` com o documento daquela `revision`, a origem, o cliente e um resumo (web: `Edição no app`; MCP: ferramenta e alvo, ou `apply_ops: 3 update_agent, 2 delete_agent`). Ficam as 30 últimas por workflow. Não há rota REST para o histórico: ele é lido e restaurado pelo MCP (`list_revisions`, `diff_revisions`, `restore_revision`, ver `docs/mcp.md`).

`WorkflowDetail`: `{ id, revision, updatedAt, document, migratedFrom? }`. `document` é o objeto `workspace` (schema de `@agentis/core/agent-file`). Documento gravado em versão antiga do formato é migrado na leitura e `migratedFrom` informa a versão de origem.

### `GET /api/workflows`

Query: `q` (busca em nome e descrição, sem diferenciar maiúsculas; `%` e `_` valem como texto), `project` = `<uuid>` (só os workflows desse projeto; projeto alheio, inexistente ou excluído devolve lista vazia) \| `none` (só os sem projeto; sem `project`, lista todos), `sort` = `updated` (padrão) \| `created` \| `name`, `order` = `desc` (padrão) \| `asc`, `limit` 1 a 100 (padrão 48), `offset` ≥ 0. Desempate por id.

Resposta: `{ "items": WorkflowSummary[], "total": 12, "limit": 48, "offset": 0, "usage": { "bytes": 18432, "limitBytes": 104857600 } }`. `usage` é o armazenamento ocupado pelos workflows ativos do usuário contra a cota.

Toda resposta de `/api/workflows/*`, `/api/projects/*` e `/api/mcp-tokens/*` leva `Cache-Control: no-store`.

### `POST /api/workflows`

Corpo: `{ "name"?: string, "example"?: boolean, "projectId"?: string | null }`. Sem nome: "Novo workflow" (ou "Exemplo: revisão de código" com `example`). 201 com `WorkflowDetail`. 409 `workflow_limit` no 201º. `projectId` de projeto alheio, inexistente ou excluído responde 404 e nada é criado.

### `GET /api/workflows/:id` e `GET /api/workflows/:id/head`

`head` devolve `{ "revision": 2, "updatedAt": "...", "lastEditSource": "web" }`, sem o documento. Serve para polling e para reconexão do SSE.

### `PUT /api/workflows/:id`

Salva o documento inteiro. Corpo: `{ "revision": 1, "document": { ...workspace } }`, com `document.id` igual ao `:id`. Cabeçalho opcional `X-Agentis-Client`.

```json
{ "revision": 2, "updatedAt": "2026-11-30T20:54:53.605Z", "summary": { "...": "WorkflowSummary" } }
```

- 409 `revision_conflict` com `current` quando `revision` não é a atual (nada é gravado).
- 422 `invalid_document` com `errors`; 422 `document_id_mismatch`; 413 acima de 20 MB.
- Limite de 120 salvamentos por minuto por usuário; corpo acima de 1 MB também conta no limite de 30 escritas grandes por hora.
- Pan e zoom não são documento: o web não grava só por mover a câmera. O viewport de cada aparelho fica no `localStorage`.
- Rascunho é aceito: o servidor não exige agente com descrição nem skill ligada (RN-05).
- O servidor grava o documento já validado e sem chaves desconhecidas; use a resposta ou refaça o `GET` se precisar do texto exato.

### `PATCH /api/workflows/:id`

Corpo: `{ "name"?: string, "description"?: string, "revision"?: number, "projectId"?: string | null }` (pelo menos um de `name`, `description` e `projectId`). `name` e `description` aplicam `updateWorkspace` do core no documento e sobem a revisão; com `revision`, confere como o `PUT`. `projectId` move o workflow (como `POST /api/workflows/move`): sozinho, não exige nem altera `revision`, não muda `updatedAt` nem o documento e não publica evento no SSE. Projeto de destino alheio, inexistente ou excluído responde 404. 200 com `WorkflowSummary`.

### `POST /api/workflows/move`

Corpo: `{ "workflowIds": string[] (1 a 100), "projectId": string | null }` (`null` = "Sem projeto"). Resposta: `{ "moved": 2 }` (ids repetidos contam uma vez). Tudo ou nada: algum id alheio, inexistente ou excluído, ou projeto de destino alheio, inexistente ou excluído, responde 404 e nada muda. Não altera `revision`, `updatedAt`, documento nem miniatura, e não publica evento no SSE.

### `POST /api/workflows/:id/duplicate`

Corpo opcional `{ "name"?: string }` (padrão "<nome> (cópia)"). Ids novos em tudo. A cópia fica no mesmo projeto do original. 201 com `WorkflowSummary`.

### `DELETE /api/workflows/:id` e `POST /api/workflows/:id/restore`

`DELETE` faz exclusão branda (204). `restore` desfaz em até 1 hora (200 com `WorkflowSummary`; 404 depois disso). O workflow volta ao projeto dele se o projeto estiver ativo; senão, volta para "Sem projeto" (`projectId: null`). Linhas vencidas são apagadas de vez ao excluir outro workflow do mesmo dono e no boot da API.

### `GET /api/workflows/:id/events` (SSE)

`Content-Type: text/event-stream`; autenticado pelo cookie (use `new EventSource(url)`, que envia cookie no mesmo domínio). Até 5 conexões abertas por usuário (a 6ª recebe 429). Heartbeat a cada 25 s (comentário `: heartbeat`). A sessão é conferida a cada 60 s e o fluxo fecha se ela cair. Eventos:

```
event: ready
data: {"revision":1,"updatedAt":"...","lastEditSource":"web"}

event: updated
data: {"revision":2,"updatedAt":"...","source":"web","clientId":"aba-42"}

event: deleted
data: {}
```

`updated` traz `source` (`web` ou `mcp`), `clientId` (do cabeçalho `X-Agentis-Client`, quando enviado) e `clientName` (nome do cliente MCP, quando houver). O documento não vai no evento: busque com `GET /api/workflows/:id`. Regra para o cliente: ignorar o evento se `clientId` for o da própria aba ou se `revision` ≤ a conhecida. Na reconexão, compare com `ready.revision` (ou com `/head`). Se o SSE falhar 3 vezes, caia para polling de `/head` a cada 10 s. O barramento é em memória: vale para uma instância da API.

## Sala ao vivo

Execuções narradas pela IA (ferramentas MCP `live_*`, ver `docs/mcp.md`) e lidas pela página Ao vivo. Ficam em memória por usuário (RN-54): somem quando a API reinicia. Schemas em `packages/core/src/contract/live.ts`.

### `GET /api/live`

`200 { runs: LiveRun[] }`, da mais nova para a mais antiga. `LiveRun`: `id`, `title`, `goal`, `workflowId`, `clientName`, `demo`, `status` (`running`, `done`, `failed`, `cancelled`), `summary`, `startedAt`, `updatedAt`, `finishedAt`, `agents[]` (`key`, `name`, `color`, `icon`, `role`, `status`, `task`, `progress`, `startedAt`, `updatedAt`, `finishedAt`, `position`: `{ x, y }` do canvas ou `null`, `step`: etapa do agente na delegação do orquestrador de entrada ou `null`, `metrics`: `{ durationMs, tokensIn, tokensOut, toolCalls }` com cada campo inteiro ou `null`, ou `null` quando a IA não mandou números, `instanceOf`: `key` do agente base quando é uma instância criada por um relato `<slug>#<n>` (n de 2 a 99; `key` `<slug>#<n>`, `name` `<nome> #<n>`, com cor, ícone, papel e `step` do base, `position` `null`, e as arestas de origem do base copiadas para ela), ou `null`), `edges[]` (`from`, `to`) e `entries[]` (`id`, `at`, `kind`: `run_started`, `agent`, `note` ou `run_finished`, `agent`, `status`, `text`).

### `GET /api/live/events` (SSE)

Mesmas regras do SSE de workflow (cookie, até 5 conexões por usuário, heartbeat de 25 s, sessão conferida a cada 60 s). Eventos: `ready` (`{ runs }`, o retrato inteiro), `run` (o `LiveRun` sem `entries`), `entry` (`{ runId, entry }`) e `removed` (`{ runIds }`). Na reconexão, `ready` substitui o estado.

### `POST /api/live/demo`

`201 { run }`. Começa uma execução simulada (`demo: true`) com um time fictício que trabalha por cerca de 30 s pelo mesmo canal. Até 6 por minuto por usuário (429).

### `POST /api/live/clear`

`200 { runIds }`: remove as execuções que não estão em andamento.

### `POST /api/live/:id/dismiss`

`200 { runIds: [id] }`: tira a execução da sala, em qualquer estado. Simulação em andamento para na hora. Execução real em andamento também sai; os próximos relatos da IA recebem "Run not found" e ela segue o trabalho sem narrar. Execução de outro usuário ou inexistente: 404.

## Projetos

Pasta de um nível que agrupa workflows do mesmo dono (RN-43 a RN-47). Um workflow fica em no máximo um projeto; sem projeto, aparece em "Sem projeto". Escrita em projeto não usa `revision`.

`ProjectSummary`:

```json
{
  "id": "6f1c2d3e-0000-7000-8000-000000000000",
  "name": "Cliente Acme",
  "color": "purple",
  "position": 3,
  "workflowCount": 4,
  "createdAt": "2026-12-01T12:00:00.000Z",
  "updatedAt": "2026-12-01T12:00:00.000Z"
}
```

`color` é uma das cores de `AGENT_COLORS` (`red`, `blue`, `green`, `yellow`, `purple`, `orange`, `pink`, `cyan`). `position` é a ordem manual (índice fracionário). `workflowCount` conta os workflows ativos do projeto.

| Rota                             | Corpo                             | Resposta                                                                                                                                                                                                                                           |
| -------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/projects`              |                                   | `{ "items": ProjectSummary[], "unassignedCount": 3 }`, só ativos, ordenados por `position` (desempate por id). Sem paginação. `unassignedCount` conta os workflows ativos em "Sem projeto".                                                        |
| `POST /api/projects`             | `{ "name", "color"? }`            | 201 `ProjectSummary`. Nome de 1 a 80 caracteres, aparado. Sem `color`, o servidor usa a cor da paleta menos usada pelos projetos do usuário. Entra no fim da ordem. 409 `project_name_taken` ou `project_limit`.                                   |
| `PATCH /api/projects/:id`        | `{ "name"?, "color"?, "after"? }` | `ProjectSummary`. Pelo menos um campo. `after` é o id do projeto que fica antes (`null` = primeiro); id desconhecido ou o próprio projeto responde 404. Quando não sobra espaço entre os vizinhos, a ordem é renumerada. 409 `project_name_taken`. |
| `DELETE /api/projects/:id`       |                                   | 200 `{ "movedWorkflowIds": string[], "restorableUntil": "..." }`. Exclusão branda: os workflows não são excluídos e passam a ser lidos como "Sem projeto".                                                                                         |
| `POST /api/projects/:id/restore` |                                   | `ProjectSummary`. Vale por 1 hora (404 depois). Os workflows voltam ao projeto, exceto os movidos para outro lugar nesse meio tempo. 409 `project_name_taken` se o nome foi tomado; 409 `project_limit` no teto.                                   |

Unicidade do nome: entre os projetos ativos do usuário, sem diferenciar maiúsculas nem acentos (`projectNameKey` do core, gravado em `name_key` com índice único parcial). Projeto de outro dono responde 404 em todas as rotas. Projetos excluídos há mais de 1 hora são apagados de vez ao excluir outro projeto do mesmo dono e na limpeza periódica da API (junto dos workflows); o `on delete set null` zera o `project_id` dos workflows que ainda apontavam para ele.

## Comunidade

O dono compartilha um workflow; qualquer pessoa com conta o encontra, dá estrela e importa uma cópia vinculada (RN-49 a RN-53). Todas as rotas pedem sessão e conferem origem nas escritas. Listagem desligada, inexistente ou de workflow excluído responde 404 `not_found`, sem dizer de quem é.

Rotas do dono, em `/api/workflows/:id`:

| Rota                 | Corpo / query        | Resposta                                                                                                                                                                                              |
| -------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /:id/community` |                      | `CommunityStatus` (`{ listingId, shared, starCount, copyCount, sharedAt }`) ou `null` se nunca foi compartilhado. Só o dono (outro usuário: 404).                                                     |
| `PUT /:id/community` | `{ "shared": bool }` | `CommunityStatus`. Liga (cria a listagem ou reativa a mesma, mantendo id, link e estrelas) ou desliga (esconde, não apaga). 422 `listing_empty` sem agente; 409 `workflow_linked` em cópia vinculada. |
| `POST /:id/detach`   |                      | `WorkflowSummary` com `community: null`. Idempotente: num workflow que já é comum devolve o mesmo resumo, sem mudar a `revision`. Não tem volta.                                                      |

Rotas de qualquer usuário, em `/api/community`:

| Rota                                    | Corpo / query                                                                              | Resposta                                                                                                                                                                                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/community`                    | `q?` (nome e descrição, até 100), `sort=stars\|recent` (padrão `stars`), `limit`, `offset` | `CommunityListingPage`: `{ items: CommunityListing[], total, limit, offset }`. Só listagens ligadas cujo original não está excluído. `recent` ordena por `sharedAt`.                                                                                     |
| `GET /api/community/:listingId`         |                                                                                            | `CommunityListingDetail`: `CommunityListing` + `agents[{ name, description, role }]`, `skills[{ name, description }]`, `delegationCount`. Sem instruções nem arquivos.                                                                                   |
| `PUT /api/community/:listingId/star`    |                                                                                            | `{ "starred": true, "starCount" }`. Idempotente. 409 `own_listing` para o dono; 404 se desligada.                                                                                                                                                        |
| `DELETE /api/community/:listingId/star` |                                                                                            | `{ "starred": false, "starCount" }`. Idempotente.                                                                                                                                                                                                        |
| `POST /api/community/:listingId/import` | `{ "projectId"?: uuid \| null }` (corpo opcional)                                          | 201 `WorkflowSummary` da cópia vinculada (`lastEditSource: "import"`). Projeto alheio ou excluído: 404. 409 `already_imported` (com `workflowId`) ou `own_listing`. Conta na cota de workflows (RN-15). 30 por hora por usuário (429 com `Retry-After`). |

`CommunityListing`: `{ id, name, description, author: { name }, starCount, copyCount, agentCount, skillCount, thumbnail, sharedAt, updatedAt, starredByMe, mine, myCopyId }`. `myCopyId` é o id da cópia vinculada do usuário, ou `null`.

Excluir a conta apaga as estrelas dela e desconta a contagem das listagens. Quando o original é apagado de vez, a listagem sai junto e as cópias viram workflows comuns.

## Tokens MCP

Todas exigem sessão (cookie). O servidor MCP está em `/api/mcp` (ver `docs/mcp.md`); aqui estão a tabela, as rotas e o middleware `mcpBearerAuth` que o protege.

`McpTokenItem`: `{ id, name, prefix, scope, createdAt, expiresAt, lastUsedAt, lastUsedClient }`. O `prefix` é o começo do token (`agt_SLNh`) para a lista.

| Rota                         | Corpo                                                                                            | Resposta                                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/mcp-tokens`        |                                                                                                  | `{ "items": McpTokenItem[] }`, só ativos (não revogados nem vencidos), mais novos primeiro                                                        |
| `POST /api/mcp-tokens`       | `{ "name": string (1 a 80), "scope": "read" \| "write", "expiresInDays": 7 \| 30 \| 90 \| 365 }` | 201 `{ "token": "agt_...", "item": McpTokenItem }`; `Cache-Control: no-store`. 409 `token_limit` com 20 ativos. 10 criações por hora por usuário. |
| `DELETE /api/mcp-tokens/:id` |                                                                                                  | 204; vale na hora. 404 se não for seu ou já estiver revogado.                                                                                     |

O `token` aparece só na resposta do `POST`. No banco fica apenas o `sha256` em hex. `write` inclui `read`. Trocar a senha ou excluir a conta revoga todos os tokens.

Formato: `agt_` + 43 caracteres base64url (32 bytes aleatórios). Uso: `Authorization: Bearer agt_...`. O token não autentica as rotas REST acima.

### Middleware para o servidor MCP

`apps/api/src/mcp-tokens/bearer.ts`:

- `mcpBearerAuth({ service, limiter, webOrigin, allowedHosts, requireVerifiedEmail })` confere nesta ordem: `Host` na lista (403), `Origin` presente e diferente de `WEB_ORIGIN` (403), token na query string (401), `Authorization: Bearer` válido, ativo, não vencido e de usuário com e-mail verificado (401 com `WWW-Authenticate: Bearer realm="agentis"`), limite de 120 chamadas por minuto por token e 300 por usuário (429). Põe `c.var.mcp = { userId, tokenId, tokenName, scope, expiresAt }` e grava o último uso (no máximo 1 vez por minuto).
- `requireScope(c, 'write')` lança 403 `insufficient_scope` para token de leitura.
- O usuário vem sempre de `c.var.mcp.userId`, nunca de argumento de ferramenta.
- Escrita de workflow pelo MCP usa `services.workflows.mutateWorkflow(userId, id, expectedRevision, fn, { source: 'mcp', clientName })`, que roda numa transação com `select ... for update`, confere a revisão, valida o documento inteiro, atualiza contagens e miniatura e publica o evento SSE depois do commit. `fn` recebe o `Workspace` e devolve `Result<Workspace, E>` (as funções puras do `packages/core`).

### Download dos arquivos de uma skill pelo MCP

`GET /api/downloads/:secret` entrega o `.tar` criado pela ferramenta `create_skill_download`, sem sessão e sem `Bearer`: o segredo `agd_...` é guardado como hash sha256 em `mcp_downloads`. Uso único, 15 minutos, e só enquanto o token MCP que o criou estiver ativo (leitura ou escrita). Resposta `application/x-tar` com `Content-Disposition: attachment; filename="<slug>.tar"` e `Cache-Control: no-store`; o tar é montado na hora com o estado atual do workflow. Vencido, usado, inexistente ou skill apagada: 404 `not_found`. Limite: 60 por minuto por IP. O log troca o segredo por `:secret`.

### Envio de arquivo pelo MCP

`PUT /api/uploads/:secret` recebe o arquivo cru no corpo (qualquer `Content-Type`), sem sessão, sem `Bearer` e sem conferir `Origin`: o segredo `agu_` + 43 caracteres base64url, criado pela ferramenta `create_file_upload`, é a credencial. No banco fica só o `sha256`. O log de requisições grava o caminho como `/api/uploads/:secret`.

- Corpo até 800 KB (413), texto UTF-8 não vazio de até 200 mil caracteres (422 `validation_failed`, sem gastar o link).
- O link é marcado como usado num `UPDATE ... RETURNING` atômico, só se não venceu (15 min), não foi usado e o token MCP que o criou continua ativo e com escopo `write`. Fora disso: 404 `not_found`.
- Grava como `update_skill` com `upsertFiles` em `mutateWorkflow` (`source: "mcp"`, `clientName` do `User-Agent`), sem `expectedRevision`. Skill apagada ou limite do documento: 422 `validation_failed`; cópia vinculada: 409 `workflow_linked`.
- 200 `{ "workflowId", "skillId", "path", "chars", "revision" }`, com `Cache-Control: no-store`.

## Limites de uso

| Alvo                                                              | Chave           | Limite                                                                      |
| ----------------------------------------------------------------- | --------------- | --------------------------------------------------------------------------- |
| Login                                                             | IP              | 5 por 60 s                                                                  |
| Login (conta só as falhas, depois de um 401)                      | e-mail + IP     | 5 por 15 min                                                                |
| Login (conta só as falhas)                                        | e-mail (hash)   | 50 por hora                                                                 |
| Cadastro                                                          | IP              | 3 por 10 min                                                                |
| Recuperar senha e reenviar verificação                            | e-mail + IP     | 3 por hora (429)                                                            |
| Recuperar senha e reenviar verificação                            | e-mail (hash)   | 10 por hora; acima disso responde o mesmo 200 genérico, sem mandar o e-mail |
| Redefinir senha, trocar senha, excluir conta                      | IP              | 5 por 10 min                                                                |
| Login social e ligar conta                                        | IP              | 10 por minuto                                                               |
| API logada em geral                                               | usuário         | 300 por minuto                                                              |
| `PUT /api/workflows/:id`                                          | usuário         | 120 por minuto                                                              |
| `PUT` acima de 1 MB                                               | usuário         | 30 por hora                                                                 |
| Criar token MCP                                                   | usuário         | 10 por hora                                                                 |
| `POST /api/projects` e `POST /api/projects/:id/restore` (somados) | usuário         | 60 por hora                                                                 |
| `POST /api/community/:listingId/import`                           | usuário         | 30 por hora                                                                 |
| MCP                                                               | token / usuário | 120 / 300 por minuto                                                        |
| `PUT /api/uploads/:secret`                                        | IP              | 60 por minuto; 50 links abertos por token                                   |
| `GET /api/downloads/:secret`                                      | IP              | 60 por minuto; 50 links abertos por token                                   |

Renomear, reordenar e excluir projeto e mover workflow entram só no limite geral da API logada; o lote de `POST /api/workflows/move` (até 100 ids) conta como um pedido. Os limites de projetos são travas contra abuso, não limites de produto.

O IP é o do socket. `X-Forwarded-For` é ignorado, a menos que `TRUSTED_IP_HEADER` aponte para o cabeçalho que o proxy reescreve. Em dev todos os usuários chegam pelo proxy do Vite e dividem o IP `127.0.0.1`, então o limite de login por IP é compartilhado.

## Variáveis de ambiente

| Variável                                   | Padrão                                                   | Uso                                                                                                                                        |
| ------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                             | obrigatória                                              | Postgres da aplicação                                                                                                                      |
| `DATABASE_URL_TEST`                        | `postgres://agentis:agentis@127.0.0.1:5432/agentis_test` | Banco dos testes (precisa terminar em `_test`; é recriado a cada `vitest run`)                                                             |
| `API_PORT`                                 | `3000`                                                   | Porta da API (escuta em `127.0.0.1`)                                                                                                       |
| `BETTER_AUTH_SECRET`                       | obrigatória, 32+ caracteres                              | Segredo da sessão. `openssl rand -base64 32`. Em produção não pode começar com `dev-only`                                                  |
| `BETTER_AUTH_URL`                          | obrigatória                                              | Origem pública do site (`http://localhost:5173`). Base dos callbacks `/api/auth/callback/google` e `/github`; `https` liga cookie `Secure` |
| `WEB_ORIGIN`                               | obrigatória                                              | Única origem aceita em `Origin`                                                                                                            |
| `MCP_PUBLIC_URL`                           | `http://localhost:3000/api/mcp`                          | URL do MCP mostrada na tela "Conectar IA"                                                                                                  |
| `MCP_ALLOWED_HOSTS`                        | `localhost:3000,127.0.0.1:3000`                          | Hosts aceitos pelo MCP, mais o host de `WEB_ORIGIN` (o site repassa `/api` pelo proxy)                                                     |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | vazios                                                   | Ligam o Google (precisa das duas)                                                                                                          |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | vazios                                                   | Ligam o GitHub (precisa das duas)                                                                                                          |
| `MAIL_DRIVER`                              | `console`                                                | `console` (link no log da API) ou `memory`. Em produção `console` impede o boot                                                            |
| `REQUIRE_EMAIL_VERIFICATION`               | `true`                                                   | Exige e-mail verificado para entrar                                                                                                        |
| `CHECK_PWNED_PASSWORDS`                    | só em produção                                           | Consulta o Have I Been Pwned ao definir senha                                                                                              |
| `TRUSTED_IP_HEADER`                        | vazio                                                    | Cabeçalho do proxy com o IP real (usa o último valor)                                                                                      |
| `LOG_LEVEL`                                | `info`                                                   | `debug`, `info`, `warn`, `error`                                                                                                           |

## Comandos

Na raiz: `npm run dev` (banco, migrations, API e web), `db:up`, `db:down`, `db:generate` (nova migration a partir do schema Drizzle), `db:migrate`, `db:seed`, `db:reset` (recria o schema, migra e roda o seed), `auth:generate` (regera `src/db/schema/auth.ts` a partir da config do Better Auth; não edite esse arquivo à mão), `test`, `typecheck`, `lint`.

Seed: usuário `demo@agentis.test` com senha `agentis-demo` (e-mail já verificado), o projeto "Exemplos" e dois workflows: "Exemplo: revisão de código" (sem projeto) e "Exemplo: time com orquestrador" (no projeto "Exemplos"). É idempotente e recusado com `NODE_ENV=production`.

## Banco

- `users`, `sessions`, `accounts`, `verifications`: geradas pelo Better Auth; ids em texto; `sessions` e `accounts` com `ON DELETE CASCADE`.
- `workflows`: `id uuid` (igual a `document.id`), `owner_id` com cascade, `name`, `description`, `document jsonb`, `document_version`, `revision`, contagens, `size_bytes`, `thumbnail jsonb`, `last_edit_source`, `created_at`, `updated_at`, `deleted_at`. Índices parciais por dono (`deleted_at is null`) para atualização, criação e nome.
- `projects`: `id uuid` (uuidv7), `owner_id` com cascade, `name`, `name_key` (nome sem acento e em minúsculas, para a unicidade), `color`, `position double precision`, `created_at`, `updated_at`, `deleted_at`. Índice único parcial `(owner_id, name_key)` e índice `(owner_id, position)`, ambos com `deleted_at is null`.
- `workflows.project_id`: `uuid` nulo com FK para `projects.id` `on delete set null` e índice parcial `(owner_id, project_id)`. O banco não garante que projeto e workflow são do mesmo dono; o serviço confere em toda escrita.
- `mcp_tokens`: `token_hash` único, `token_prefix`, `scope`, `expires_at`, `last_used_at`, `last_used_client`, `revoked_at`, com cascade no usuário.
- `mcp_uploads`: bilhetes de envio de arquivo pelo MCP (`user_id`, `token_id` e `workflow_id` com cascade, `skill_id`, `path`, `secret_hash` único, `expires_at`, `used_at`). Vencidos são apagados quando o usuário cria outro.
- `rate_limits`: contador por chave e janela (upsert atômico).
- Migrations: `apps/api/drizzle/0000_initial.sql`, `0001_projects.sql` (tabela `projects` e coluna `workflows.project_id`), `0002_community.sql` e `0003_mcp_uploads.sql`.

## Decisões que divergem dos planos

- Senha de 8 a 128 caracteres, link de verificação de 1 hora e de recuperação de 30 minutos (plano de segurança), em vez das 24 h e 1 h da RN-21 do arquiteto. Ajuste a RN-21.
- E-mail verificado é exigido para entrar (`REQUIRE_EMAIL_VERIFICATION=true`), como pede a segurança. Com `false`, o `/api/config` informa e o web pode mostrar só a faixa de aviso.
- Sem OpenAPI nesta etapa (único cliente está no mesmo repositório), com o contrato acima e os schemas zod como fonte.
- Criar e revogar token não exige sessão "fresca" nem reautenticação (a segurança sugeriu); fica como melhoria quando o web tiver o fluxo de reautenticar.
