# Agentis

Monorepo npm (apps/web React 19 + Vite, apps/site Astro com landing e docs públicas, apps/api Hono + Better Auth + Drizzle + Postgres, packages/core domínio) com canvas de agentes e skills, contas, painel de workflows e servidor MCP. Roda só no navegador. Interface em português do Brasil.

## Comandos

- `cp .env.example .env` e `npm install` na primeira vez. Docker precisa estar rodando.
- `npm run dev`: sobe o Postgres (Docker), aplica migrations e inicia API (3000) e app (5173). Abra http://localhost:5173.
- `npm run dev:site`: landing e docs (Astro) em http://localhost:4321. Botão "Entrar no app" usa `PUBLIC_APP_URL`; sem ela, `http://localhost:5173` no dev e `https://agentis.blackred.com.br` no build. Não crie `apps/site/.env` com localhost: o `deploy/deploy.sh` builda local e levaria o link errado.
- `npm run check`: typecheck, lint, format:check, testes de core, web e api, e build. Rode antes de dar algo por pronto.
- `npm test` (core, web e api; sobe o banco), `npm run test:changed` (só o que a mudança afeta), `npm run test:unit` (core e web, sem Docker).
- `npm run lint`, `npm run typecheck`, `npm run format`.
- `npm run db:up`, `db:down`, `db:migrate`, `db:generate`, `db:reset` (recria e semeia), `db:seed`.
- Usuário de demonstração do seed: `demo@agentis.test` e senha `agentis-demo`.
- Em dev os e-mails (verificação, recuperação de senha) saem no console da API, linhas `[dev-mail] Link: ...`.
- Gerenciador: npm (pnpm não está instalado).

## Índice de código (CodeGraph)

- Antes de ler ou mudar código, consulte o índice pelo MCP `codegraph` (`codegraph_explore`) em vez de grep e leitura arquivo a arquivo.
- Primeira vez na máquina: `codegraph init .` na raiz. O índice fica em `.codegraph/` (fora do git) e o watcher o mantém atualizado.
- Índice desatualizado ou travado: `codegraph sync .`, `codegraph index .` (recria) ou `codegraph unlock .`. `codegraph status .` mostra o estado.

## Convenções

- Sem comentários no código.
- `packages/core` é puro: sem React, Hono, Drizzle, postgres, Better Auth nem MCP. Operações imutáveis devolvem `Result`. Canvas, API e MCP escrevem pelas mesmas funções do core (uma regra de negócio, um lugar).
- Os apps importam o domínio por `@agentis/core` (e `/agent-file`, `/commands`, `/contract`, `/layout`, `/team-skill`, `/testing`).
- No web, feature importa outra só por `@/features/<nome>`. Acesso a armazenamento e arquivos só em `apps/web/src/shared/platform`; chamadas à API só em `apps/web/src/shared/api`.
- Toda rota da API confere o dono do recurso (outro dono responde 404) e tem teste de negação. Escrita em workflow leva `revision`.
- Mudou o schema do documento do workflow: nova versão, migração e fixture (`docs/formato-agent.md`). Mudou o schema do banco: `npm run db:generate`.
- Mudou o contrato da API: atualize os schemas de resposta em `packages/core/src/contract` (o web importa por `@agentis/core/contract` e `apps/api/test/contract.test.ts` valida as respostas reais contra eles), os schemas de entrada em `apps/api/src/contract` e `docs/api.md`.
- Produção num domínio só, `agentis.blackred.com.br`: site (apps/site) em `/` e `/docs`; app (apps/web) em `/app` e nas rotas de login (`/entrar`, `/cadastro`, `/esqueci-senha`, `/redefinir-senha`, `/verificar-email`); API em `/api`. Rota nova de primeiro nível no app exige incluir no regex do `deploy/nginx/agentis.blackred.com.br.conf`.
- Docs públicas em `apps/site/src/content/docs/*.md` (frontmatter `title`, `description`, `section`, `order`). Mudou recurso visível ao usuário: atualize a doc e, se for destaque, a landing.
- Sem app desktop.
- `motion/react`: use `useIsPresent`, nunca `usePresence` (trava a saída do `AnimatePresence`; o ESLint barra).
- TypeScript fica em `~6.0.3` (motivo no ARCHITECTURE.md). postgres.js fica na 3.x.
- Não faça commit nem push sem o usuário pedir.

## Leia antes de mexer

- `ARCHITECTURE.md`: pastas e regras de importação.
- `BACKLOG.md`: o que falta e os critérios de aceite.
- `docs/regras-de-negocio.md`: RN-01 a RN-53.
- `docs/api.md` e `docs/mcp.md`: contrato da API e do servidor MCP.
- `docs/MOTION.md`: toda tela e todo gesto têm transição pelos tokens; nada aparece nem some de uma vez.
