# Especificação: Comunidade

O dono compartilha um workflow genérico com a comunidade Agentis. Quem tem conta encontra o workflow na página Comunidade (ou pelo link que o dono mandou), dá estrela e importa uma cópia para um dos seus projetos. A cópia acompanha as atualizações do original enquanto ele estiver compartilhado. Se o dono parar de compartilhar, cada cópia fica como estava naquele momento e não recebe mais nada.

Status: implementado (B-46 a B-49), em 2026-12-02. Divergências da implementação: a sincronização também roda ao duplicar; a cópia importada nasce com `lastEditSource` `import` e `community` só marca a atualização vinda do original; a sincronização ignora a cota de armazenamento; restaurar uma cópia excluída quando já existe outra vinculada da mesma listagem devolve a restaurada como workflow comum; `detach` é idempotente e não muda a revisão; ao excluir a conta, as estrelas dela são apagadas e descontadas; "Recentes" ordena por `sharedAt`; `community` do `WorkflowSummary` é sempre enviado (`null` ou objeto); o editor descobre a cópia vinculada pela lista de workflows, porque `GET /api/workflows/:id` não traz `community`. Regras novas: RN-49 a RN-53 (seção 2).

## 0. Decisões

| Tema                                    | Decisão                                                                                                                                                                                                                        | Motivo                                                                                                                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| O que é publicado                       | O documento salvo do workflow, sempre a última revisão. Não há botão "publicar versão".                                                                                                                                        | O pedido é "recebe as atualizações enquanto estiver liberado". Quem quer editar sem que a comunidade veja o meio do caminho para de compartilhar, edita e libera de novo. |
| Como a cópia recebe atualizações        | Por puxada: ao listar, abrir ou ler a cópia, o servidor copia o documento do original se a revisão dele for maior. Uma consulta `update ... from` por usuário.                                                                 | Sem fila nem leque de escritas quando o dono salva: o custo é de quem lê, e só quando há novidade. Funciona igual para o web, o MCP e as skills por MCP.                  |
| Cópia editável?                         | Não enquanto vinculada. Abre no editor só para leitura, com "Desvincular para editar". Desvincular torna a cópia um workflow comum e para as atualizações.                                                                     | Editar uma cópia que o servidor sobrescreve perderia trabalho. Desvincular é explícito e não volta atrás.                                                                 |
| Parar de compartilhar                   | A listagem sai da Comunidade e o link mostra "indisponível". As cópias ficam vinculadas e congeladas (sem atualizações). Compartilhar de novo retoma as atualizações das cópias ainda vinculadas e mantém as estrelas.         | É exatamente "fica com a cópia de antes do bloqueio". Retomar ao liberar de novo é o comportamento menos surpreendente.                                                   |
| Excluir o original                      | Excluído (mesmo na janela de 1 hora) conta como não compartilhado. Quando o original é apagado de vez, a listagem é apagada junto e as cópias viram workflows comuns, independentes.                                           | Ninguém perde a própria cópia.                                                                                                                                            |
| Quem vê                                 | Só quem tem conta (todas as rotas pedem login). O link leva ao login com `next=` e volta para a página.                                                                                                                        | O app inteiro é por conta; sem página pública não há indexação nem raspagem anônima.                                                                                      |
| O que a página mostra antes de importar | Nome, descrição, autor (nome da conta), estrelas, número de cópias, miniatura, e a lista de agentes (nome, descrição, papel) e de skills (nome, descrição). Instruções completas só depois de importar.                        | Dá para avaliar o time sem despejar o conteúdo inteiro numa página de listagem.                                                                                           |
| Estrelas                                | Uma por pessoa por workflow, liga e desliga. O dono não dá estrela no próprio. Contagem guardada na listagem e atualizada na mesma transação.                                                                                  | Pedido do usuário; contagem denormalizada para ordenar barato.                                                                                                            |
| Uma cópia por pessoa                    | Enquanto a pessoa tiver uma cópia vinculada daquela listagem, importar de novo responde 409 com o id da cópia ("Abrir sua cópia"). Depois de desvincular pode importar outra. O dono não importa o próprio (usa Duplicar).     | Evita cópias repetidas que recebem as mesmas atualizações.                                                                                                                |
| Cópia compartilhada de novo             | Proibido: uma cópia vinculada não pode ser compartilhada (409 `workflow_linked`). Desvinculada, é um workflow comum e pode.                                                                                                    | Impede republicar o trabalho de outra pessoa como se fosse seu enquanto ainda é dela.                                                                                     |
| Workflow vazio                          | Só compartilha workflow com pelo menos 1 agente (422 `listing_empty`).                                                                                                                                                         | Listagem vazia não serve a ninguém.                                                                                                                                       |
| MCP                                     | Sem ferramentas de comunidade nesta etapa. `list_workflows` e `get_workflow` mostram o vínculo; escrita numa cópia vinculada falha com `workflow_linked`. A cópia aparece como skill `/agentis:<nome>` como qualquer workflow. | Escopo menor; o uso principal é pela tela.                                                                                                                                |

## 1. Modelo de dados

Nova tabela `community_listings` (`apps/api/src/db/schema/community.ts`):

| Coluna                     | Tipo                              | Regra                               |
| -------------------------- | --------------------------------- | ----------------------------------- |
| `id`                       | `uuid` PK                         | Vai no link: `/app/comunidade/<id>` |
| `workflow_id`              | `uuid` FK `workflows.id`, único   | `on delete cascade`                 |
| `owner_id`                 | `text` FK `users.id`              | `on delete cascade`                 |
| `shared`                   | `boolean`                         | `true` = liberado                   |
| `shared_at`                | `timestamptz`                     | Última vez que foi liberado         |
| `unshared_at`              | `timestamptz` nulo                | Última vez que foi bloqueado        |
| `star_count`               | `integer` default 0, `check >= 0` |                                     |
| `created_at`, `updated_at` | `timestamptz`                     |                                     |

Índice `community_listings_shared_stars_idx (shared, star_count desc, shared_at desc)`.

Nova tabela `community_stars`: `listing_id` (FK cascade), `user_id` (FK cascade), `created_at`; PK `(listing_id, user_id)`.

Em `workflows`:

- `source_listing_id uuid null` FK `community_listings.id` `on delete set null`.
- `source_revision integer null`: revisão do original copiada por último.
- Índice único `workflows_owner_source_idx (owner_id, source_listing_id) where deleted_at is null and source_listing_id is not null`.
- `last_edit_source` ganha o valor `community` (atualização vinda do original).

Migração por `npm run db:generate`. Só acrescenta.

## 2. Regras de negócio (entram em `docs/regras-de-negocio.md`)

### RN-49 Compartilhar na comunidade

- Só o dono liga ou desliga. Outro usuário: 404.
- Precisa de pelo menos 1 agente (422 `listing_empty`). Cópia vinculada não pode ser compartilhada (409 `workflow_linked`).
- Ligar cria a listagem (ou reativa a existente, mantendo id, link e estrelas). Desligar esconde a listagem; ela não é apagada.
- O diálogo avisa que tudo do workflow (instruções, skills e arquivos) fica visível para qualquer pessoa com conta, e que não se deve pôr segredo.

### RN-50 Cópia vinculada

- Importar cria um workflow do importador, no projeto escolhido (ou "Sem projeto"), com o documento atual do original, `source_listing_id` e `source_revision`. Conta na cota de workflows e de armazenamento (RN-15).
- Enquanto a listagem estiver compartilhada e o original existir, ao listar, abrir, consultar a revisão ou ler pelo MCP, a cópia recebe o documento, o nome e a descrição do original quando a revisão dele for maior. A revisão da cópia sobe 1 e `last_edit_source` vira `community`.
- Listagem desligada ou original excluído: a cópia não muda mais ("congelada"). Religar retoma.
- Cópia vinculada é só leitura: salvar, `apply_ops`, editar pelo MCP e renomear respondem 409 `workflow_linked`. Mover de projeto, duplicar e excluir são permitidos (a duplicata é um workflow comum).
- Desvincular (`POST /api/workflows/:id/detach`) zera o vínculo; o workflow vira comum e editável. Não tem volta.
- Uma cópia vinculada ativa por pessoa e listagem (409 `already_imported`, com `workflowId`). O dono não importa o próprio (409 `own_listing`).
- Travas contra abuso: 30 importações por hora por usuário (429 com `Retry-After`).

### RN-51 Estrela

- Uma por pessoa por listagem; dar de novo não muda nada (idempotente), tirar também.
- O dono não dá estrela no próprio (409 `own_listing`). Listagem desligada: 404.
- As estrelas ficam guardadas quando a listagem é desligada e voltam ao religar. Conta excluída leva as estrelas dela.

### RN-52 Página Comunidade

- Lista as listagens ligadas cujo original não está excluído. Ordem padrão: mais estrelas (empate: liberado mais recente). Opção "Recentes". Busca por nome e descrição.
- Cada item: nome, descrição, autor, estrelas, cópias vinculadas, contagem de agentes e skills, miniatura, se eu dei estrela, se é meu, e o id da minha cópia vinculada, se houver.

### RN-53 Link

- O link é `/app/comunidade/<id da listagem>`. Sem login, vai ao login e volta. Listagem desligada ou inexistente: "Este workflow não está disponível na comunidade." (404 na API, sem dizer de quem é).

## 3. API (entra em `docs/api.md`)

Todas com sessão. Respostas em `packages/core/src/contract` (schemas zod); entradas em `apps/api/src/contract`.

| Método e rota                           | Corpo / query                                 | Resposta                                                                                                                                 |
| --------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/workflows/:id/community`      |                                               | `CommunityStatus`: `{ listingId, shared, starCount, copyCount, sharedAt } \| null` (só o dono)                                           |
| `PUT /api/workflows/:id/community`      | `{ shared: boolean }`                         | `CommunityStatus`                                                                                                                        |
| `POST /api/workflows/:id/detach`        |                                               | `WorkflowSummary`                                                                                                                        |
| `GET /api/community`                    | `q?`, `sort=stars\|recent`, `limit`, `offset` | `{ items: CommunityListing[], total, limit, offset }`                                                                                    |
| `GET /api/community/:listingId`         |                                               | `CommunityListingDetail`: `CommunityListing` + `agents[{ name, description, role }]`, `skills[{ name, description }]`, `delegationCount` |
| `PUT /api/community/:listingId/star`    |                                               | `{ starred: true, starCount }`                                                                                                           |
| `DELETE /api/community/:listingId/star` |                                               | `{ starred: false, starCount }`                                                                                                          |
| `POST /api/community/:listingId/import` | `{ projectId?: uuid \| null }`                | 201 `WorkflowSummary`                                                                                                                    |

`CommunityListing`: `{ id, name, description, author: { name }, starCount, copyCount, agentCount, skillCount, thumbnail, sharedAt, updatedAt, starredByMe, mine, myCopyId }`.

`WorkflowSummary` ganha `community`: `null`, `{ kind: 'source', listingId, shared }` ou `{ kind: 'copy', listingId, following }` (`following` = a listagem está ligada e o original existe).

Erros novos: `workflow_linked` (409), `already_imported` (409, com `workflowId`), `own_listing` (409), `listing_empty` (422). Projeto alheio no import: 404.

## 4. Core

- Contratos novos em `packages/core/src/contract`.
- `packages/core/src/community/`: `listingPreview(workspace)` (agentes com papel, skills, contagem de delegações, sem instruções) e `canShare(workspace)`.

## 5. Web

- Item "Comunidade" no menu lateral (`AppLayout`), rotas `/app/comunidade` e `/app/comunidade/:listingId`, feature `apps/web/src/features/community`; chamadas em `apps/web/src/shared/api/communityApi.ts`.
- Página Comunidade: busca, ordem (Mais estrelas / Recentes), grade de cartões com miniatura, autor, estrelas (botão), cópias e "Importar"/"Abrir sua cópia". Carregamento, vazio e erro com transição pelos tokens (`docs/MOTION.md`).
- Página da listagem: cabeçalho, agentes e skills, estrela, "Copiar link", "Importar" com escolha de projeto (reusar `ProjectPicker`), e estado "indisponível".
- Compartilhar: entrada "Compartilhar na comunidade…" no menu do cartão e na barra do editor. Diálogo com interruptor, aviso de privacidade, link com "Copiar", estrelas e cópias. Desabilitado (com motivo) para cópia vinculada e workflow sem agente.
- Cópia vinculada: selo no cartão ("Da comunidade" ou "Congelada"); no editor, faixa "Cópia da comunidade: recebe as atualizações do autor" (ou "o autor parou de compartilhar") com "Desvincular para editar" (confirmação). Canvas, inspetores e atalhos de edição ficam só leitura.
- Selo "Na comunidade" no cartão do original compartilhado.

## 6. MCP (entra em `docs/mcp.md`)

- `list_workflows` e `get_workflow` incluem `community` como no `WorkflowSummary`.
- Escritas numa cópia vinculada: erro de ferramenta com a mensagem de `workflow_linked`.
- Sem ferramentas novas.

## 7. Testes

- API: ligar, desligar e religar; negação para outro dono (404); `listing_empty`; cópia não compartilha; listar só ligadas e sem original excluído; ordem por estrelas e recentes; estrela idempotente, dono não dá estrela, estrela em desligada é 404; importar em projeto próprio, em projeto alheio (404), duas vezes (409 com id), o próprio (409), cota; sincronização ao ler depois de o dono salvar; congelamento ao desligar e retomada ao religar; escrita na cópia é 409 (REST e MCP); desvincular; original apagado de vez deixa a cópia comum; contratos validados em `contract.test.ts`.
- Core: `listingPreview`.
- Web: página da comunidade (lista, estrela otimista, importar), diálogo de compartilhar, editor só leitura da cópia.

## 8. Fora de escopo

- Página pública sem login, comentários, denúncia e moderação, categorias e tags, ferramentas MCP de comunidade, notificações de atualização, histórico de versões publicadas.

## 9. Backlog

- B-46 Banco e API da comunidade (listagem, estrela, importação, sincronização, desvincular).
- B-47 Página Comunidade e página da listagem.
- B-48 Compartilhar e cópia só leitura no editor.
- B-49 Documentação (API, MCP, RN-49 a RN-53).
