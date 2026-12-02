---
title: API REST
description: Resumo da API REST do Agentis, com autenticação por sessão, rotas principais, revisão e erros.
section: Referência
order: 8
---

A API REST é a que o próprio app usa. Ela é feita para o navegador (sessão por cookie, sem CORS). Para automação por scripts e IA, prefira o [servidor MCP](/docs/mcp), que usa token. Contrato completo: `docs/api.md` no repositório.

## Regras gerais

- Prefixo `/api`. Respostas em JSON.
- Autenticação por **cookie de sessão** (`agentis.session_token`, HttpOnly). O token MCP (`agt_...`) não vale nas rotas REST.
- Toda escrita (`POST`, `PUT`, `PATCH`, `DELETE`) confere `Origin` (precisa ser a origem do app) e `Sec-Fetch-Site`; senão, 403 `forbidden_origin`. O corpo precisa ser `application/json` (415 caso contrário). Não existe CORS.
- Rotas fora de `/api/config`, `/api/health` e `/api/auth/*` exigem sessão: sem ela, 401.
- Recurso de outro usuário responde 404, igual a inexistente.
- Datas em ISO 8601 UTC; ids são UUID.

## Rotas principais

| Rota                                               | Para quê                                                                                                              |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `GET /api/config`                                  | Provedores sociais ativos, URL do MCP, limites, política de senha (sem sessão).                                       |
| `GET /api/health`                                  | Estado do serviço.                                                                                                    |
| `/api/auth/*`                                      | Cadastro, login, sessão, senha e conta (Better Auth). Veja [Conta](/docs/conta).                                      |
| `GET /api/workflows`                               | Lista com `q`, `project` (id ou `none`), `sort` (`updated`, `created`, `name`), `order`, `limit` (1 a 100), `offset`. |
| `POST /api/workflows`                              | Cria (`name?`, `example?`, `projectId?`).                                                                             |
| `GET /api/workflows/:id`                           | Documento completo e `revision`.                                                                                      |
| `GET /api/workflows/:id/head`                      | Só a revisão atual, para checar mudanças.                                                                             |
| `PUT /api/workflows/:id`                           | Salva o documento inteiro (com `revision`).                                                                           |
| `PATCH /api/workflows/:id`                         | Renomeia, muda a descrição ou o projeto.                                                                              |
| `POST /api/workflows/move`                         | Move até 100 workflows de projeto, tudo ou nada.                                                                      |
| `POST /api/workflows/:id/duplicate`                | Duplica.                                                                                                              |
| `DELETE /api/workflows/:id`                        | Exclusão branda.                                                                                                      |
| `POST /api/workflows/:id/restore`                  | Restaura em até 1 hora.                                                                                               |
| `GET /api/workflows/:id/events`                    | Eventos em tempo real (SSE).                                                                                          |
| `GET/POST/PATCH/DELETE /api/projects`              | Projetos; `POST /api/projects/:id/restore` desfaz a exclusão (1 hora).                                                |
| `GET /api/community` e `/api/community/:listingId` | Listagens da [Comunidade](/docs/comunidade); `PUT/DELETE .../star` e `POST .../import`.                               |
| `GET/PUT /api/workflows/:id/community`             | Estado de compartilhamento (só o dono).                                                                               |
| `POST /api/workflows/:id/detach`                   | Desvincula uma cópia da Comunidade.                                                                                   |
| `GET/POST/DELETE /api/mcp-tokens`                  | Lista, cria e revoga tokens do MCP.                                                                                   |
| `POST /api/mcp`                                    | Servidor MCP (token, não sessão).                                                                                     |

## Revisão e conflito

Todo workflow tem uma `revision`. `PUT` envia `{ "revision": 3, "document": { ... } }`. Se a revisão do servidor for outra, a resposta é **409 `revision_conflict`**, com `current` (revisão, data e origem da última edição), e nada é gravado. Releia, mescle e envie de novo.

O documento aceita rascunho (descrição e instruções vazias). Chaves desconhecidas são descartadas. Cópias vinculadas da Comunidade respondem 409 `workflow_linked` a qualquer escrita.

O cabeçalho opcional `X-Agentis-Client` identifica a aba nas escritas; ele volta no evento SSE para a aba ignorar a própria mudança.

## Formato de erro

Erros usam `application/problem+json` (RFC 9457), sempre com `requestId`:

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

Entrada inválida (422 `validation_failed`) traz `errors` com `field`, `code` e `message`.

| Status | `code`                                                   | Quando                                                  |
| ------ | -------------------------------------------------------- | ------------------------------------------------------- |
| 401    | `unauthorized`                                           | Sem sessão.                                             |
| 403    | `forbidden_origin`                                       | `Origin` ou `Sec-Fetch-Site` fora do permitido.         |
| 404    | `not_found`                                              | Não existe, é de outro dono ou foi excluído.            |
| 409    | `revision_conflict`                                      | `revision` desatualizada.                               |
| 409    | `workflow_limit`, `project_limit`, `token_limit`         | Teto atingido ([Limites](/docs/limites)).               |
| 409    | `project_name_taken`                                     | Já existe projeto com esse nome.                        |
| 409    | `workflow_linked`                                        | Cópia vinculada: só leitura.                            |
| 413    | `document_too_large`, `storage_quota`                    | Documento ou cota de armazenamento acima do limite.     |
| 415    | `unsupported_media_type`                                 | Corpo que não é JSON.                                   |
| 422    | `validation_failed`, `invalid_document`, `listing_empty` | Entrada ou documento inválido; compartilhar sem agente. |
| 429    | `rate_limited`                                           | Limite de uso, sempre com `Retry-After` (segundos).     |

As rotas `/api/auth/*` respondem no formato do Better Auth (`{ "message", "code" }`).
