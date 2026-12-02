# Continuar o trabalho (handoff de 2026-11-30)

Estado do Agentis ao trocar de conta do Claude e o que falta, na ordem.

## Pronto e no `main`

- Web só no navegador (Tauri removido), monorepo `apps/web`, `apps/api`, `packages/core`.
- Contas: e-mail e senha, Google e GitHub (Better Auth). Painel antes do canvas, página da conta, "Conectar IA" com tokens MCP.
- Sub-agentes: ligação agente → agente, papel derivado (Orquestrador, Sub-agente, Agente), menu ao soltar a linha no vazio, `.agent` v2.
- Servidor MCP remoto em `apps/api/src/mcp` (tokens pessoais, `apply_ops`, tempo real no canvas).
- Revisado por segurança, qualidade e frontend; 25 ajustes aplicados. `npm run check` passava com 882 testes.

## Chaves e ambiente

- `.env` local (fora do git) tem `GITHUB_CLIENT_ID/SECRET` e `GOOGLE_CLIENT_ID/SECRET`.
- GitHub: OAuth App "Agentis" (Client ID `Ov23liKwjwqzdcVX829s`), retornos `http://localhost:5173`, `http://127.0.0.1:5173` e `https://agentis.blackred.com.br` em `/api/auth/callback/github` (com o app em `app.`, cadastrar `https://app.agentis.blackred.com.br/api/auth/callback/github`).
- Google: projeto `agentis-516322` (conta gnerprocs@gmail.com), client "Agentis Web", retornos `http://localhost:5173` e `https://agentis.blackred.com.br` em `/api/auth/callback/google` (com o app em `app.`, cadastrar `https://app.agentis.blackred.com.br/api/auth/callback/google`). Em modo "Testando": só usuários de teste entram (gnerprocs@gmail.com). Publicar exige política de privacidade e termos no domínio.
- Vite fixado em `127.0.0.1:5173`. No login com Google use `http://localhost:5173`.
- Testes de navegador: o Chrome com a extensão do Claude pode estar em outra máquina. Use Playwright headless local (ex.: `npm i playwright` numa pasta temporária e `npx playwright install chromium`).

## Delegação universal e quadro de coordenação (descartado)

O plano, os exportadores e o runtime foram construídos e depois removidos em 2026-12-02: o time chega à IA pelo MCP, como skills (`docs/mcp.md`, B-44 e B-45 do `BACKLOG.md`). Os documentos de pesquisa e desenho desta pasta saíram junto.

## Depois

- Deploy: site (landing e docs) em `https://agentis.blackred.com.br` e app + API em `https://app.agentis.blackred.com.br` (vhosts em `deploy/nginx/`), na Vagner-VM (Ubuntu 20.04, Docker, nginx no host em 80/443, Cloudflare na frente, disco em 94%). Apps em container presos a `127.0.0.1`, nginx como proxy. Mostrar o plano e pedir ok antes de mexer na VM e na Cloudflare.
- Política de privacidade e termos, para publicar o app do Google.
- Pan com 150 nós ficou lento (16 fps no headless), registrado no B-15.
- CI do GitHub precisa subir Postgres para os testes da API.
