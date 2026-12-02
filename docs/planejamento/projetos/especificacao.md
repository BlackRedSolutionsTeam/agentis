# Especificação: Projetos

Separar os workflows (canvas) de cada usuário em **Projetos**, no mesmo molde dos grupos de projetos do Framia (`framia/docs/specs/project-groups.md`): um nível só, cada workflow em no máximo um projeto, "Sem projeto" para o resto.

Status: implementado (B-39 a B-43), em 2026-12-01. Divergências da implementação: o inspetor do workflow não existe, então "Mover para projeto…" fica na barra do editor; o arrastar é nativo e não funciona por toque (no celular, mover é pelo menu do card). Regras novas: RN-43 a RN-47 (seção 2). Itens do backlog: B-39 a B-43 (seção 9).

## 0. Decisões

| Tema                     | Decisão                                                                                           | Motivo                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O que é um projeto       | Pasta de um nível que agrupa workflows. Não tem documento, canvas nem conteúdo próprio.           | Mesmo papel do grupo no Framia. O workflow continua sendo a unidade de edição, revisão e exportação.                                                        |
| Subprojeto               | Não existe.                                                                                       | Mesmo corte do Framia; evita árvore no painel, no MCP e na URL.                                                                                             |
| Dono                     | O usuário (`owner_id`). Sem equipe nem compartilhamento.                                          | O Agentis ainda não tem equipes (RN-26: cada usuário só vê os próprios workflows). Se equipes vierem, o projeto passa a pertencer à equipe, como no Framia. |
| Workflow sem projeto     | `project_id` nulo, mostrado como "Sem projeto", sempre por último.                                | Workflows existentes não precisam de migração de dados.                                                                                                     |
| Projeto no `.agent`      | Não entra. O `.agent` não muda de versão.                                                         | Projeto é organização da conta, não do time de agentes. Exportar, importar e duplicar continuam portáteis.                                                  |
| Mover workflow           | Não muda `revision`, `updatedAt` nem `document`. Não publica `updated` no SSE.                    | Mover não é editar: não pode gerar conflito de revisão com o canvas aberto nem reordenar "Atualizado recentemente".                                         |
| Excluir projeto          | Branda, com restauração em até 1 hora, igual ao workflow (RN-16). Os workflows não são excluídos. | Mesmo padrão de "Desfazer" do painel.                                                                                                                       |
| Excluir projeto pelo MCP | Não existe.                                                                                       | Mesmo corte do Framia ("Deleting groups is left to people").                                                                                                |

## 1. Modelo de dados

Nova tabela `projects` em `apps/api/src/db/schema/projects.ts`:

| Coluna                     | Tipo                 | Regra                                                                           |
| -------------------------- | -------------------- | ------------------------------------------------------------------------------- |
| `id`                       | `uuid` PK            |                                                                                 |
| `owner_id`                 | `text` FK `users.id` | `on delete cascade`                                                             |
| `name`                     | `text`               | 1 a 80 caracteres (`LIMITS.name`), aparado                                      |
| `color`                    | `text`               | Uma das 8 cores de `AGENT_COLORS` (RN-11)                                       |
| `position`                 | `double precision`   | Ordem manual (índice fracionário: média dos vizinhos, sem reescrever os outros) |
| `created_at`, `updated_at` | `timestamptz`        |                                                                                 |
| `deleted_at`               | `timestamptz` nulo   | Exclusão branda                                                                 |

Índices e restrições:

- `name_key text`: o nome sem acento e em minúsculas (`projectNameKey` do core). Único `projects_owner_name_idx (owner_id, name_key) where deleted_at is null`, o que garante a unicidade sem acento no próprio banco.
- `projects_owner_position_idx (owner_id, position) where deleted_at is null`.
- `check` do tamanho do nome, como em `workflows`.

Em `workflows`: nova coluna `project_id uuid null` com FK para `projects.id` `on delete set null` e índice `workflows_owner_project_idx (owner_id, project_id) where deleted_at is null`.

O banco não garante que o projeto e o workflow são do mesmo dono. O serviço confere em toda escrita (`requireOwnProject`), como o `requireGroupOf` do Framia.

Migração: `npm run db:generate`. Só acrescenta tabela e coluna. Todo workflow existente fica em "Sem projeto". O seed cria para `demo@agentis.test` o projeto "Exemplos" com o time de exemplo dentro.

## 2. Regras de negócio (entram em `docs/regras-de-negocio.md`)

### RN-43 Projeto

- Agrupa workflows do mesmo dono. Um workflow fica em no máximo um projeto; sem projeto, aparece em "Sem projeto".
- Nome de 1 a 80 caracteres, único entre os projetos ativos do usuário sem diferenciar maiúsculas nem acentos. Nome repetido responde 409 `project_name_taken`.
- Cor escolhida da paleta. Sem cor no pedido, o servidor usa a cor da paleta menos usada pelos projetos do usuário.
- Ordem manual. Projeto novo entra no fim.
- Não há limite de produto: o Agentis é gratuito. Existem só travas contra abuso, para um usuário não sobrecarregar o servidor: teto de 1.000 projetos ativos por usuário (`LIMITS.projects`, o 1.001º responde 409 `project_limit`) e 60 criações de projeto por hora por usuário (429 com `Retry-After`). Ninguém de uso normal chega perto.

### RN-44 Mover workflow

- Mover para outro projeto ou para "Sem projeto" não altera `revision`, `updatedAt`, `document` nem a miniatura, e não publica evento no SSE.
- O projeto de destino precisa ser do mesmo dono e estar ativo; senão, 404.
- Mover vários de uma vez é tudo ou nada (até 100 workflows por pedido).

### RN-45 Criar, duplicar, importar e restaurar com projeto

- Criar e importar aceitam `projectId`. No painel, o projeto vem do filtro aberto.
- Duplicar mantém o projeto do original.
- Restaurar um workflow excluído o devolve ao projeto dele se o projeto estiver ativo; senão, ele volta para "Sem projeto".

### RN-46 Excluir projeto

- Pede confirmação com o nome e quantos workflows passam para "Sem projeto". Os workflows nunca são excluídos junto.
- A exclusão é branda: o projeto some das listas e os workflows dele aparecem em "Sem projeto" (a leitura trata `project_id` de projeto excluído como nulo). O toast "Desfazer" fica 8 s (`UNDO_WINDOW_MS`) e `POST /api/projects/:id/restore` vale por 1 hora: os workflows voltam ao projeto, exceto os que foram movidos para outro lugar nesse meio tempo.
- Depois de 1 hora, a limpeza apaga o projeto de vez e o `on delete set null` zera o `project_id` que restou.
- Restaurar com o nome já tomado por outro projeto ativo responde 409 `project_name_taken`.
- Não existe pelo MCP.

### RN-47 Projeto na exportação

- O `.agent` e o `.zip` não levam o projeto. Importar um `.agent` não cria projeto.

Muda também a RN-15 (cita o limite de projetos) e a RN-26 (projeto de outro dono responde 404).

## 3. API (entra em `docs/api.md`)

Toda rota confere o dono (outro dono responde 404) e tem teste de negação. Respostas com `Cache-Control: no-store`. Escrita em projeto não usa `revision` (projeto não tem documento); conflitos de nome e limite respondem 409.

`ProjectSummary`:

```json
{
  "id": "6f1c…",
  "name": "Cliente Acme",
  "color": "purple",
  "position": 3,
  "workflowCount": 4,
  "createdAt": "2026-12-01T12:00:00.000Z",
  "updatedAt": "2026-12-01T12:00:00.000Z"
}
```

`WorkflowSummary` ganha `projectId: string | null`.

| Rota                             | Corpo ou query                                                   | Resposta                                                                                                           |
| -------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `GET /api/projects`              |                                                                  | `{ items: ProjectSummary[], unassignedCount }` ordenado por `position`. Sem paginação (até 1.000 linhas pequenas). |
| `POST /api/projects`             | `{ name, color? }`                                               | 201 `ProjectSummary`. 409 `project_name_taken` ou `project_limit`.                                                 |
| `PATCH /api/projects/:id`        | `{ name?, color?, after? }`                                      | `ProjectSummary`. `after` é o id do projeto anterior (`null` = primeiro).                                          |
| `DELETE /api/projects/:id`       |                                                                  | 200 `{ movedWorkflowIds, restorableUntil }`                                                                        |
| `POST /api/projects/:id/restore` |                                                                  | `ProjectSummary`. 404 depois de 1 hora.                                                                            |
| `GET /api/workflows`             | nova query `project` = `<uuid>` \| `none`                        | Sem `project`, lista todos (como hoje).                                                                            |
| `POST /api/workflows`            | novo `projectId?`                                                |                                                                                                                    |
| `POST /api/workflows/import`     | nova query `project?` (o corpo é o texto do `.agent`)            |                                                                                                                    |
| `PATCH /api/workflows/:id`       | novo `projectId?: string \| null`                                | Não exige nem altera `revision` quando só `projectId` vem.                                                         |
| `POST /api/workflows/move`       | `{ workflowIds: string[] (1 a 100), projectId: string \| null }` | `{ moved }`. Tudo ou nada: algum id alheio ou inexistente responde 404 e nada muda.                                |

Contrato: schemas de resposta em `packages/core/src/contract` (`projectSummarySchema`, `projectListSchema`, `projectId` no `workflowSummarySchema`), schemas de entrada em `apps/api/src/contract` e casos novos em `apps/api/test/contract.test.ts`. Novos códigos na tabela de erros: `project_name_taken`, `project_limit`.

Limites de uso (tabela de `docs/api.md`, travas contra abuso): `POST /api/projects` e `POST /api/projects/:id/restore` têm 60 por hora por usuário. Renomear, reordenar, excluir e mover entram no limite geral da API logada (300 por minuto). O lote de `POST /api/workflows/move` (até 100 ids) conta como um pedido.

## 4. Core

- `LIMITS.projects = 1000` (trava contra abuso, não limite de produto) em `packages/core/src/limits.ts`.
- `packages/core/src/projects/`: funções puras `validateProjectName`, `nextColor(usedColors)`, `positionAfter(sortedPositions, afterId)`, `projectNameKey` (chave sem acento e sem caixa para a unicidade) e `respacePositions` (renumera de 1 a n quando não sobra espaço entre dois vizinhos; `positionAfter` devolve `position-exhausted`), com `Result`. API e MCP usam as mesmas funções.
- Nada muda em `agent-file`, `export` nem `commands`.

## 5. Web

### Painel `/app`

- **Barra lateral de projetos** (≥ 1100 px), entre a navegação e a grade: "Todos os workflows", a lista de projetos (bolinha de cor, nome, contagem) na ordem manual, "Sem projeto" e o botão "Novo projeto". Recolhe num trilho como a biblioteca de skills (B-38), com a escolha no `localStorage` via `shared/platform`.
- Abaixo de 1100 px a barra vira um seletor no topo da toolbar (folha no celular), com as mesmas opções.
- O filtro fica na URL: `/app?projeto=<id>` ou `/app?projeto=sem`. Sem o parâmetro, "Todos". Projeto inexistente ou excluído cai em "Todos" com toast.
- **Vista "Todos"**: uma seção por projeto, na ordem manual, com cabeçalho (cor, nome, contagem, recolher e menu "…") e "Sem projeto" por último. Seção recolhida fica guardada no navegador. Projeto vazio mostra "Arraste workflows para cá". A busca (`q`) e a ordenação valem dentro de cada seção; seção sem resultado some enquanto há busca.
- **Vista de um projeto**: só a grade ou lista daquele projeto, com o nome e a cor no título da página.
- **Menu "…" do projeto** (barra e cabeçalho da seção): Renomear, Mudar cor, Excluir. Renomear é edição no lugar (F2 também).
- **Diálogo "Novo projeto"**: nome (até 80) e cor. Criar abre o filtro do projeto novo.
- **Mover**: no menu do card, "Mover para projeto…" abre um diálogo com busca, a lista de projetos, "Sem projeto" e "Novo projeto…" (cria e move numa só ação). Atalho `M` no card focado.
- **Arrastar**: card até um projeto da barra lateral ou até outra seção move o workflow; cabeçalho de seção e item da barra arrastam para reordenar projetos. O alvo acende como na biblioteca de skills (anel e rótulo "Soltar para mover"). Pelo teclado, o diálogo "Mover" cobre o mesmo caso.
- **Seleção múltipla** (Shift ou Cmd/Ctrl + clique, ou caixa no modo lista) com a ação "Mover N para projeto…" usando `POST /api/workflows/move`.
- **Novo workflow e importar** dentro de um projeto já o colocam lá. O `NewWorkflowDialog` ganha o campo "Projeto" (padrão: o filtro aberto).
- **Estados**: esqueleto da barra junto com o dos cards; erro com "Tentar de novo"; painel sem nenhum projeto mostra a barra só com "Todos" e "Sem projeto" e um convite discreto para criar o primeiro.
- Mover e reordenar são otimistas (TanStack Query) com rollback e toast de erro, como `useWorkflowActions`.

### Canvas `/app/w/:id`

- A barra do editor mostra "Projeto / Workflow". Clicar no projeto volta ao painel filtrado (`/app?projeto=<id>`), com a mesma guarda de saída (gravar antes de sair).
- O inspetor do workflow ganha o campo "Projeto" (mesmo diálogo de mover).

### Motion (`docs/MOTION.md`)

- Card que muda de seção sai com `layout` animado até a seção de destino (ou encolhe até o item da barra lateral, quando a seção está recolhida ou filtrada).
- Seção recolhe e abre com transição de altura pelos tokens; contagem do projeto anima o número.
- Projeto novo entra na barra com o padrão de entrada de lista; excluído sai antes do toast "Desfazer".
- Trocar de filtro faz a grade sair e entrar como a troca de ordenação atual.
- Acrescentar essas linhas em "Lista de transições do app".

### Organização do código

- `apps/web/src/features/projects/`: `ProjectSidebar`, `ProjectPicker` (seletor móvel), `ProjectSection`, `ProjectDialog`, `MoveToProjectDialog`, `useProjects.ts`, `projectParams.ts` e testes.
- `apps/web/src/shared/api/projectsApi.ts` e `queryKeys.projects`.
- O `dashboard` importa só por `@/features/projects`.

## 6. MCP (entra em `docs/mcp.md`)

| Ferramenta       | Escopo  | Entrada                                          | Saída                                                              |
| ---------------- | ------- | ------------------------------------------------ | ------------------------------------------------------------------ |
| `list_projects`  | `read`  |                                                  | `{ items: [{ id, name, color, workflowCount }], unassignedCount }` |
| `create_project` | `write` | `name`, `color?`                                 | `{ project }`                                                      |
| `update_project` | `write` | `projectId`, `name?`, `color?`, `after?`         | `{ project }`                                                      |
| `move_workflow`  | `write` | `workflowIds[]` (1 a 100), `projectId` ou `null` | `{ moved }`                                                        |

Mudam:

- `list_workflows`: novo `projectId?` (`"none"` = sem projeto); cada item traz `project: { id, name } | null`.
- `create_workflow`, `duplicate_workflow`, `import_agent_file`: novo `projectId?` (duplicar sem ele mantém o do original).
- `get_workflow`: traz `project`.
- O recurso `agentis://guide` ganha um parágrafo: perguntar ou listar projetos antes de criar um workflow quando o usuário citar um cliente ou tema.

Contagem: 29 ferramentas (9 de leitura e 20 de escrita). Erros no padrão atual: `Project not found ... Call list_projects to get a valid projectId.`, `A project named "X" already exists ...`, `The account reached the safety limit of 1000 projects ...`; o MCP já tem o limite próprio de 120/300 por minuto.

## 7. Testes

- **Core**: nome (vazio, 81 caracteres, unicidade sem acento), `nextColor`, `positionAfter` (início, meio, fim, vizinhos muito próximos).
- **API** (`apps/api/test/projects.test.ts`, Postgres real): CRUD; teto de 1.000 e 429 na 61ª criação na mesma hora; nome repetido; reordenar; excluir leva os workflows para "Sem projeto" e restaurar os devolve, menos os movidos no meio; restaurar depois de 1 h dá 404; limpeza zera `project_id`; mover não muda `revision` nem `updatedAt`; mover em lote é tudo ou nada; duplicar mantém o projeto; restaurar workflow com projeto excluído vai para "Sem projeto".
- **Negação** (`isolation.test.ts`): ler, renomear, excluir e restaurar projeto alheio; mover workflow próprio para projeto alheio; mover workflow alheio; criar e importar com `projectId` alheio. Todos 404 e nada muda.
- **Contrato** (`contract.test.ts`): listar projetos, criar, `WorkflowSummary` com `projectId`.
- **MCP** (`mcp.test.ts`): as quatro ferramentas novas, `list_workflows` filtrado, token `read` sem as de escrita.
- **Web**: `projectParams.test.ts` (URL), `useProjects.test.tsx` (otimista e rollback de mover e reordenar), diálogo de mover pelo teclado.
- **Navegador**: roteiro com Playwright em 1440 px e 390 px: criar projeto, criar workflow dentro, arrastar card para outro projeto, recolher seção, excluir projeto e desfazer, abrir o canvas e voltar pelo nome do projeto. Sem rolagem horizontal.

## 8. Fora de escopo

- Subprojetos e pastas aninhadas.
- Projetos compartilhados, equipes e permissão por projeto.
- Exportar um projeto inteiro (vários `.agent` ou um `.zip` com vários times).
- Skills compartilhadas entre workflows do mesmo projeto.
- Ícone ou imagem do projeto (só cor).

## 9. Backlog (entra no `BACKLOG.md`)

| Item                             | Entrega                                                                                                                                           | Pronto quando                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| B-39 Projetos no banco e no core | Tabela, coluna, migração, seed, `LIMITS.projects` e funções puras                                                                                 | `npm run db:reset` cria o projeto "Exemplos"; testes do core passam       |
| B-40 API de projetos             | Rotas da seção 3, contrato e `docs/api.md`                                                                                                        | Testes de API, negação e contrato passam                                  |
| B-41 Painel com projetos         | Barra lateral, seletor móvel, seções, filtro na URL, diálogos, mover (menu, arrastar, teclado, lote), novo workflow e importar no projeto, motion | Roteiro no navegador em 1440 px e 390 px conferido                        |
| B-42 Projeto no canvas           | Caminho "Projeto / Workflow" na barra e campo no inspetor                                                                                         | Voltar pelo nome do projeto abre o painel filtrado, com a guarda de saída |
| B-43 Projetos no MCP             | Ferramentas da seção 6, guia e `docs/mcp.md`                                                                                                      | `mcp.test.ts` passa; `apply_ops` intocado                                 |

Ordem: B-39 → B-40 → (B-41, B-42, B-43 em paralelo; B-41 e B-42 não podem editar o mesmo arquivo ao mesmo tempo).

## 10. Em aberto

- Nome "Projeto" ou "Pasta"? Esta spec usa "Projeto", como pedido. Se o Agentis ganhar equipes depois, "Projeto" continua coerente com o Framia.
- Ao abrir `/app` sem parâmetro, lembrar o último projeto aberto (`localStorage`) ou sempre "Todos"? Proposta: sempre "Todos".
