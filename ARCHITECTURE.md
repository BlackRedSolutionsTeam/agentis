# Arquitetura do Agentis

Monorepo npm workspaces, só web: um app React no navegador, uma API Node (contas, workflows e servidor MCP) e um pacote de domínio compartilhado.

## Por que um monorepo

São três unidades com uso diferente e um domínio comum. O canvas (web) e a API precisam das mesmas regras: operações sobre o workspace, o schema zod do documento, a migração de versões e a montagem das skills do MCP. Em `packages/core` essa regra mora num lugar só, e a API valida o documento com o mesmo schema que o app usa. O desenvolvimento roda no navegador, sem app desktop. O gerenciador é o npm (pnpm não está instalado).

## Stack

Node 26 · React 19 · Vite 8 · TypeScript 6.0 (o typescript-eslint ainda não aceita a 7) · @xyflow/react 13 · motion · zustand · Tailwind CSS 4 · zod 4 · Hono 4 · Drizzle ORM · postgres.js 3 · Postgres 18 · vitest · eslint + prettier. Site público: Astro 7 (estático, MDX, sitemap).

Contas e MCP: better-auth 1.7, react-router 7, @tanstack/react-query, @modelcontextprotocol/server 2.4 (linha estável v2; o `sdk` 1.x é a linha de manutenção).

## Estrutura

```
package.json         workspaces ["apps/*","packages/*"], scripts da raiz
tsconfig.base.json   opções comuns; tsconfig.json da raiz só referencia os projetos
eslint.config.js     um arquivo, com blocos por pacote
vitest.config.ts     projects: packages/core, apps/web, apps/api
compose.yaml         Postgres 18 local
.env.example
docs/                regras de negócio, api, mcp, schema do documento, movimento, pesquisa/
packages/core/       domínio puro compartilhado (@agentis/core)
  src/
    types, limits, ids, result, errors, slug, fieldRules, removalImpact, validateWorkspace
    delegation.ts    papel derivado, ciclos (Tarjan), altura e nível das delegações
    ops/             operações imutáveis por assunto (agents, skills, skillFiles, links, delegations, workspace, queries)
    workspaceOps.ts  porta pública das operações
    compositeOps.ts, example.ts, appInfo.ts
    commands/        applyOps: lote atômico de operações (usado pelo MCP), schema das operações, referências e posicionamento
    agent-file/      schema do documento do workflow: schemaV1 a V5 (os antigos congelados), migrations, parse, integridade, mensagens, fixtures
    team-skill/      workflow vira skill do MCP: nomes (`names.ts`), plano do time (`plan.ts`), plano de execução por etapas (`runPlan.ts`), prompt pronto de um agente (`agentBundle.ts`) e arquivos `SKILL.md`, `agents/` e `skills/` (`render.ts`), limites do Claude Code (arquivo de apoio grande fica fora do pacote, `teamSkillStatus`)
    contract/        schemas zod das respostas da API (web e testes da API usam os mesmos)
    community/       listingPreview (agentes e skills sem instruções) e canShare
    layout/          organizeLayout e placement
    index.ts, testing.ts
apps/web/            SPA React + Vite, só navegador
  src/
    app/             rotas (router.tsx), RootLayout (transição entre grupos de rota), RequireAuth, AppLayout, EditorRoute, styles.css com os tokens
    features/        auth, dashboard, account, mcp-tokens, editor, workspace, canvas, agents, skills, projects, community (página Comunidade, página da listagem e compartilhar)
    shared/          api/ (fetch, contrato, TanStack Query), ui/, motion/, platform/ (storage do navegador)
apps/site/           site público estático (Astro): landing em / e documentação em /docs
  src/
    pages/           index.astro (landing), docs/ (rotas da documentação), 404.astro
    components/      Header, Footer, Logo, landing/ (seções da landing)
    layouts/         BaseLayout (head, SEO, reveal), DocsLayout (menu lateral, índice, anterior/próxima)
    content/docs/    páginas da documentação em Markdown (coleção `docs`, schema em content.config.ts)
    styles/          global.css com os mesmos tokens do app
    config.ts        APP_URL e SIGNUP_URL a partir de PUBLIC_APP_URL
apps/api/            Node + Hono
  src/
    index.ts         serve() e encerramento limpo
    app.ts           createApp(): basePath /api, middlewares, rotas
    env.ts           zod do process.env, falha no boot com mensagem
    logger.ts        única exceção ao no-console
    auth/            Better Auth (config, política de senha, requireUser), gancho de conta
    workflows/       rotas, serviço, repositório, histórico de revisões (`revisions.ts`, as 30 últimas por workflow), miniatura, eventos em tempo real (SSE)
    community/       listagens compartilhadas, estrelas, importação e sincronização por puxada das cópias vinculadas (rotas, serviço, repositório)
    mcp-tokens/      rotas, serviço e middleware mcpBearerAuth (token só como hash)
    mcp/             rota POST /api/mcp, servidor, ferramentas, recurso e prompt
      skills/        catálogo de skills por requisição (`catalog.ts`: workflows do dono, cabeçalho X-Agentis-Project, nome e se está publicada) pela extensão de skills do MCP
    mail/            interface Mailer, mailer de console e de memória, templates
    http/            formato de erro (problem+json), validação de entrada e contexto da requisição
    security/        limite de uso, origem e tipo de conteúdo, hash de token, IP do cliente
    contract/        schemas zod e tipos do contrato da API
    db/              client.ts, runMigrations.ts, migrate/reset/seed, schema/
  drizzle/           migrations versionadas
  drizzle.config.ts, tsdown.config.ts
```

`@agentis/core` é consumido como fonte TypeScript pelo campo `exports` do `package.json` (sem build próprio): o Vite transpila no web e o tsdown empacota na API. Portas públicas: `@agentis/core`, `@agentis/core/agent-file`, `@agentis/core/commands`, `@agentis/core/contract`, `@agentis/core/layout`, `@agentis/core/team-skill`, `@agentis/core/testing`.

## Onde colocar cada coisa

- Regra de negócio nova: `packages/core/src` e `docs/regras-de-negocio.md` no mesmo PR. Canvas, API e MCP chamam as mesmas funções.
- Mudança no schema do documento do workflow: nova versão em `packages/core/src/agent-file` com migração e fixture (ver `docs/formato-agent.md`).
- Mudou o que a skill do MCP leva (arquivos, nomes, mapa de delegação): `packages/core/src/team-skill` (puro) e `apps/api/src/mcp/skills` (catálogo), com teste em `packages/core/src/team-skill/teamSkill.test.ts` e `apps/api/test/mcpSkills.test.ts`, e `docs/mcp.md`.
- Gravação de workflow: sempre por `createRow`/`lockedUpdate` do serviço (ou pelos caminhos da comunidade que chamam `recordRevisions`), para cada `revision` ficar no histórico `workflow_revisions` na mesma transação.
- Rota da API: `apps/api/src/<assunto>`, com teste de integração em `apps/api/test` (inclui o caso de negação por dono) e `docs/api.md`.
- Ferramenta MCP: `apps/api/src/mcp/tools`, entrada validada com zod, escrita só por `mutateWorkflow` e `applyOps`, e `docs/mcp.md`.
- Migration: mude o schema em `apps/api/src/db/schema`, rode `npm run db:generate` e confira o SQL.
- Acesso a armazenamento do navegador no web: só em `apps/web/src/shared/platform`.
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
- O workflow é um documento JSONB (validado com o schema do core, que também migra versões antigas na leitura) mais colunas de resumo e miniatura. Toda escrita leva a `revision`; revisão velha dá 409 e nada é gravado. Exclusão branda, com restauração em 1 hora.
- Toda rota confere o dono (recurso de outro usuário responde 404). Um teste varre as rotas `:id` e falha se aparecer uma sem caso de negação.
- Sessão por cookie HttpOnly do Better Auth; o MCP usa token pessoal (`Authorization: Bearer`), guardado só como hash, com escopo de leitura ou de escrita.
- No navegador, o `localStorage` guarda só preferências (efeitos, aba do cliente de IA) e a vista do canvas por workflow e por aparelho. `shared/platform` reúne só o acesso do navegador (storage); `StorageAdapter` tem uma implementação de navegador e a de memória serve aos testes, então não é ponto de troca de plataforma.

## Tempo real

A API publica um evento `updated` a cada gravação (web ou MCP) num barramento em memória, servido por SSE em `GET /api/workflows/:id/events`. O canvas aberto assiste ao workflow: sem edição local pendente, aplica a mudança com animação; com edição pendente, pergunta. Sem SSE, consulta `/head` a cada 10 s. O barramento em memória vale para uma instância da API; com várias, troque por `LISTEN/NOTIFY`.

A sala ao vivo (`apps/api/src/live`) segue o mesmo desenho: a IA relata pelas ferramentas MCP `live_*`, o hub em memória aplica as regras de `packages/core/src/live` e publica `run`, `entry` e `removed` por SSE em `GET /api/live/events`, que a página Ao vivo (`apps/web/src/features/live`) consome. Escolhemos SSE e não WebSocket: o fluxo é só do servidor para o navegador (a IA fala por HTTP no MCP), passa no nginx atual e reaproveita o padrão de reconexão do canvas.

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

`npm run dev` · `npm run check` · `npm run build` · `npm test` · `npm run test:unit`
