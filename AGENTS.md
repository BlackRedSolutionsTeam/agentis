# Agentis

Monorepo npm (apps/web React 19 + Vite, apps/api Hono + Better Auth + Drizzle + Postgres, packages/core domínio) com canvas de agentes e skills, contas, painel de workflows e servidor MCP. Roda só no navegador. Interface em português do Brasil.

## Comandos

- `cp .env.example .env` e `npm install` na primeira vez. Docker precisa estar rodando.
- `npm run dev`: sobe o Postgres (Docker), aplica migrations e inicia API (3000) e app (5173). Abra http://localhost:5173.
- `npm run check`: typecheck, lint, format:check, test e build. Rode antes de dar algo por pronto.
- `npm test` (sobe o banco), `npm run test:unit` (core e web, sem Docker), `npx vitest run --project api`.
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
- Os apps importam o domínio por `@agentis/core` (e `/agent-file`, `/commands`, `/contract`, `/export`, `/layout`, `/testing`).
- No web, feature importa outra só por `@/features/<nome>`. Acesso a armazenamento e arquivos só em `apps/web/src/shared/platform`; chamadas à API só em `apps/web/src/shared/api`.
- Toda rota da API confere o dono do recurso (outro dono responde 404) e tem teste de negação. Escrita em workflow leva `revision`.
- Mudou o schema do `.agent`: nova versão, migração e fixture (`docs/formato-agent.md`). Mudou o schema do banco: `npm run db:generate`.
- Mudou o contrato da API: atualize os schemas de resposta em `packages/core/src/contract` (o web importa por `@agentis/core/contract` e `apps/api/test/contract.test.ts` valida as respostas reais contra eles), os schemas de entrada em `apps/api/src/contract` e `docs/api.md`.
- Sem app desktop.
- `motion/react`: use `useIsPresent`, nunca `usePresence` (trava a saída do `AnimatePresence`; o ESLint barra).
- TypeScript fica em `~6.0.3` (motivo no ARCHITECTURE.md). postgres.js fica na 3.x.
- Não faça commit nem push sem o usuário pedir.

## Leia antes de mexer

- `ARCHITECTURE.md`: pastas e regras de importação.
- `BACKLOG.md`: o que falta e os critérios de aceite.
- `docs/regras-de-negocio.md`: RN-01 a RN-29.
- `docs/api.md` e `docs/mcp.md`: contrato da API e do servidor MCP.
- `docs/MOTION.md`: toda tela e todo gesto têm transição pelos tokens; nada aparece nem some de uma vez.
