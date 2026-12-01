# Arquitetura do Agentis

Monorepo npm workspaces, só web: um app React no navegador, uma API Node (contas, workflows e servidor MCP) e um pacote de domínio compartilhado.

## Por que um monorepo

São três unidades com uso diferente e um domínio comum. O canvas (web) e a API precisam das mesmas regras: operações sobre o workspace, o schema zod do `.agent`, a migração de versões e os exportadores. Em `packages/core` essa regra mora num lugar só, e a API valida o documento com o mesmo schema que o app usa. O desenvolvimento roda no navegador, sem app desktop. O gerenciador é o npm (pnpm não está instalado).

## Stack

Node 26 · React 19 · Vite 8 · TypeScript 6.0 (o typescript-eslint ainda não aceita a 7) · @xyflow/react 12 · motion · zustand · Tailwind CSS 4 · zod 4 · Hono 4 · Drizzle ORM · postgres.js 3 · Postgres 18 · vitest · eslint + prettier.

Contas e MCP: better-auth 1.7, react-router 7, @tanstack/react-query, @modelcontextprotocol/server 2.4 (linha estável v2; o `sdk` 1.x é a linha de manutenção).

## Estrutura

```
package.json         workspaces ["apps/*","packages/*"], scripts da raiz
tsconfig.base.json   opções comuns; tsconfig.json da raiz só referencia os projetos
eslint.config.js     um arquivo, com blocos por pacote
vitest.config.ts     projects: packages/core, packages/runtime, apps/web, apps/api, tests/integration
compose.yaml         Postgres 18 local
.env.example
docs/                regras de negócio, api, mcp, formato .agent, exportação, movimento, pesquisa/
packages/core/       domínio puro compartilhado (@agentis/core)
  src/
    types, limits, ids, result, errors, slug, fieldRules, removalImpact, validateWorkspace
    delegation.ts    papel derivado, ciclos (Tarjan), altura e nível das delegações
    ops/             operações imutáveis por assunto (agents, skills, skillFiles, links, delegations, workspace, queries)
    workspaceOps.ts  porta pública das operações
    compositeOps.ts, example.ts, appInfo.ts
    commands/        applyOps: lote atômico de operações (usado pelo MCP), schema das operações, referências e posicionamento
    agent-file/      formato .agent: schemaV1 (congelado), schemaV2, schemaV3 (exportOptions), migrations, parse, serialize, integridade, mensagens, fixtures
    export/          exportadores puros (.zip): buildExport, zip, emit/, targets/, team/ (protocolos, cobertura por ferramenta, mapa do grafo, skills de entrada)
    contract/        schemas zod das respostas da API (web e testes da API usam os mesmos)
    layout/          organizeLayout e placement
    index.ts, testing.ts
packages/runtime/    runtime do quadro e da delegação que vai no zip (@agentis/runtime)
  assets/            bin/agentis.mjs e lib/*.mjs reais (sem dependências, Node 18+): quadro, lock, guarda, linha de base, reconciliação, despacho, delegar, supervisor, MCP stdio, doctor, instalar
  src/               contract.ts (tipos, limites e códigos de saída), runtimeFiles (lista {path, content}), configs por ferramenta, generated/assets.ts (npm run embed)
  test/              executam os scripts de verdade em diretório temporário, com CLI falso
tests/integration/   ponta a ponta: zip gerado pelo código num repositório git novo (delegacao.e2e.test.ts, roda no check) e sessões reais do Claude e do Codex (cli-real.e2e.test.ts, npm run test:real)
apps/web/            SPA React + Vite, só navegador
  src/
    app/             rotas (router.tsx), RootLayout (transição entre grupos de rota), RequireAuth, AppLayout, EditorRoute, styles.css com os tokens
    features/        auth, dashboard, account, mcp-tokens, editor, workspace, canvas, agents, skills, export, import
    shared/          api/ (fetch, contrato, TanStack Query), ui/, motion/, platform/ (storage, files e dragDrop do navegador)
apps/api/            Node + Hono
  src/
    index.ts         serve() e encerramento limpo
    app.ts           createApp(): basePath /api, middlewares, rotas
    env.ts           zod do process.env, falha no boot com mensagem
    logger.ts        única exceção ao no-console
    auth/            Better Auth (config, política de senha, requireUser), gancho de conta
    workflows/       rotas, serviço, repositório, miniatura, eventos em tempo real (SSE)
    mcp-tokens/      rotas, serviço e middleware mcpBearerAuth (token só como hash)
    mcp/             rota POST /api/mcp, servidor, ferramentas, recurso e prompt
    mail/            interface Mailer, mailer de console e de memória, templates
    http/            formato de erro (problem+json), validação de entrada e contexto da requisição
    security/        limite de uso, origem e tipo de conteúdo, hash de token, IP do cliente
    contract/        schemas zod e tipos do contrato da API
    db/              client.ts, runMigrations.ts, migrate/reset/seed, schema/
  drizzle/           migrations versionadas
  drizzle.config.ts, tsdown.config.ts
```

`@agentis/runtime` guarda os arquivos do runtime como `.mjs` reais e os embute em `src/generated/assets.ts` (`npm run embed -w @agentis/runtime`; um teste falha se esquecerem). O core importa só `runtimeFiles` e as constantes dele; o runtime não importa o core.

`@agentis/core` é consumido como fonte TypeScript pelo campo `exports` do `package.json` (sem build próprio): o Vite transpila no web e o tsdown empacota na API. Portas públicas: `@agentis/core`, `@agentis/core/agent-file`, `@agentis/core/commands`, `@agentis/core/contract`, `@agentis/core/export`, `@agentis/core/layout`, `@agentis/core/testing`.

## Onde colocar cada coisa

- Regra de negócio nova: `packages/core/src` e `docs/regras-de-negocio.md` no mesmo PR. Canvas, API e MCP chamam as mesmas funções.
- Mudança no formato `.agent`: nova versão em `packages/core/src/agent-file` com migração e fixture (ver `docs/formato-agent.md`).
- Mudou um `.mjs` em `packages/runtime/assets`: rode `npm run embed -w @agentis/runtime`, ajuste os testes do runtime e, se mudar texto de protocolo, `packages/core/src/export/team/protocolText.ts`.
- Novo destino de exportação: `packages/core/src/export/targets/<destino>.ts`, teste com arquivo de referência e `docs/exportacao.md`.
- Rota da API: `apps/api/src/<assunto>`, com teste de integração em `apps/api/test` (inclui o caso de negação por dono) e `docs/api.md`.
- Ferramenta MCP: `apps/api/src/mcp/tools`, entrada validada com zod, escrita só por `mutateWorkflow` e `applyOps`, e `docs/mcp.md`.
- Migration: mude o schema em `apps/api/src/db/schema`, rode `npm run db:generate` e confira o SQL.
- Acesso a armazenamento, download ou escolha de arquivo no web: só em `apps/web/src/shared/platform`.
- Chamada à API no web: só em `apps/web/src/shared/api` (cada resposta passa por um schema zod).
- Componente usado por uma feature só: dentro dela. Sobe para `shared/ui` quando a segunda feature precisar.

## Regras de importação (reforçadas no ESLint)

- `packages/core` não importa React, Hono, Drizzle, postgres, Better Auth, MCP nem os apps.
- `apps/web` não importa Hono, Drizzle, postgres, MCP nem `apps/api`; do Better Auth só entra o cliente (`better-auth/react`), sem `adapters`, `node` nem `api`. Uma feature importa outra só por `@/features/<nome>` (`index.ts`); `@/features/*/*` é bloqueado.
- `apps/api` não importa React nem `apps/web`. `console` só em `logger.ts`.
- Os apps importam o domínio sempre pelo nome do pacote (`@agentis/core`), nunca por caminho relativo.

## Contrato da API

Os schemas de resposta (o que o web valida em cada chamada) moram em `packages/core/src/contract` e são importados por `@agentis/core/contract`; `apps/web/src/shared/api/contract.ts` só os reexporta. `apps/api/test/contract.test.ts` faz a API real responder e confere cada resposta contra esses mesmos schemas, então os dois lados não divergem em silêncio. Os schemas de entrada (corpo e query das rotas) ficam em `apps/api/src/contract`.

## Nomes

Componente `PascalCase.tsx`, hook `useAlgo.ts`, demais `camelCase.ts`, pastas `kebab-case`, testes `*.test.ts` ao lado do arquivo. Sem comentários no código.

## Dados

- Postgres 18 local pelo `compose.yaml` (`npm run db:up`), migrations Drizzle em `apps/api/drizzle`. `npm run db:reset` recria o banco e semeia o usuário de demonstração.
- O workflow é um documento JSONB (o conteúdo do `.agent`, validado com o schema do core) mais colunas de resumo e miniatura. Toda escrita leva a `revision`; revisão velha dá 409 e nada é gravado. Exclusão branda, com restauração em 1 hora.
- Toda rota confere o dono (recurso de outro usuário responde 404). Um teste varre as rotas `:id` e falha se aparecer uma sem caso de negação.
- Sessão por cookie HttpOnly do Better Auth; o MCP usa token pessoal (`Authorization: Bearer`), guardado só como hash, com escopo de leitura ou de escrita.
- No navegador, o `localStorage` guarda só preferências (efeitos, destinos de exportação, aba do cliente de IA) e a vista do canvas por workflow e por aparelho. `shared/platform` reúne só o acesso do navegador (storage, download e escolha de arquivo, arrastar e soltar); `StorageAdapter`, `FileGateway` e `FileDropAdapter` têm uma implementação de navegador e a de memória serve aos testes, então não são pontos de troca de plataforma.

## Tempo real

A API publica um evento `updated` a cada gravação (web, MCP ou importação) num barramento em memória, servido por SSE em `GET /api/workflows/:id/events`. O canvas aberto assiste ao workflow: sem edição local pendente, aplica a mudança com animação; com edição pendente, pergunta. Sem SSE, consulta `/head` a cada 10 s. O barramento em memória vale para uma instância da API; com várias, troque por `LISTEN/NOTIFY`.

## Estado (web)

- TanStack Query guarda os dados do servidor (lista de workflows, tokens, configuração).
- `useWorkspaceStore` (zustand): workflow aberto no canvas, histórico (100 passos), seleção. Cada ação chama uma operação pura do core e devolve `Result`.
- `autosave`: fila com debounce de 800 ms, espera máxima de 5 s, nova tentativa com espera crescente e estado `conflict` para 409. Grava pela API (`workflowSync`); em `pagehide` faz flush com `keepalive`.
- `useAppStore` e `useEffectsStore`: preferências de tela e de efeitos.

## Desenvolvimento

O Vite serve o app em 5173 e encaminha `/api` para a API em 3000 (`changeOrigin: false`, para o cookie de sessão ficar same-site e sem CORS aberto). `npm run dev` sobe tudo.

## Movimento

Toda tela segue `docs/MOTION.md`.

## Comandos

`npm run dev` · `npm run check` · `npm run build` · `npm test` · `npm run test:unit` · `npm run test:real` (opcional, CLIs reais)
