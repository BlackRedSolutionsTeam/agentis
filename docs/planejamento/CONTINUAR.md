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
- GitHub: OAuth App "Agentis" (Client ID `Ov23liKwjwqzdcVX829s`), retornos `http://localhost:5173`, `http://127.0.0.1:5173` e `https://agentis.blackred.com.br` em `/api/auth/callback/github`.
- Google: projeto `agentis-516322` (conta gnerprocs@gmail.com), client "Agentis Web", retornos `http://localhost:5173` e `https://agentis.blackred.com.br` em `/api/auth/callback/google`. Em modo "Testando": só usuários de teste entram (gnerprocs@gmail.com). Publicar exige política de privacidade e termos no domínio.
- Vite fixado em `127.0.0.1:5173`. No login com Google use `http://localhost:5173`.
- Testes de navegador: o Chrome com a extensão do Claude pode estar em outra máquina. Use Playwright headless local (ex.: `npm i playwright` numa pasta temporária e `npx playwright install chromium`).

## Próximo: delegação universal e quadro de coordenação (não implementado)

Pedido: o fluxo exportado deve funcionar em qualquer IA, sem o aviso "passa do limite do Codex, Cursor e Gemini", e os agentes precisam saber o que os outros alteraram ("fui mexer num arquivo e já havia alterações que não eram minhas").

Material pronto nesta pasta (`delegacao-e-quadro/`):

| Arquivo                                 | Conteúdo                                                                                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pesquisa-subagentes-por-ferramenta.md` | O que cada IA suporta de sub-agente e aninhamento                                                                                                  |
| `pesquisa-clis-sem-interface.md`        | `claude -p --agent`, `codex exec`, Cursor (virou Grok Build), Gemini (virou Antigravity), permissões e sandbox                                     |
| `pesquisa-mcp-local-e-ganchos.md`       | MCP local por stdio e ganchos de cada ferramenta                                                                                                   |
| `desenho-arquiteto.md`                  | Desenho completo dos três mecanismos                                                                                                               |
| `plano-seguranca-runtime.md`            | Riscos e testes de segurança do runtime                                                                                                            |
| `revisao-qualidade.json`                | Revisão cética: ajustes de gravidade alta são obrigatórios                                                                                         |
| `workflow-implementacao.js`             | Roteiro do workflow que implementa tudo (especificar → construir runtime e exportadores em paralelo → integrar com teste real → julgar → corrigir) |

Decisões já tomadas com o usuário (estão no roteiro):

1. Modo padrão: despacho central (orquestrador como sessão principal, demais agentes nível 1, pedido de delegação em bloco `agentis-delegar` com JSON ou ferramenta `bus_delegate`).
2. Modo opcional: recursão por processo (`.agentis/bin/delegar` abre sessão nova sem interface; em segundo plano com `iniciar/esperar/resultado`). Nesta entrega: Claude Code e Codex.
3. Quadro local em `.agentis/bus/`: eventos só-acréscimo, reservas com prazo, hashes (sem copiar conteúdo), linha de base do `git status` no início, bloqueio antes de editar, reconciliação ao terminar, MCP local stdio, ganchos onde existirem.
4. Profundidade padrão 5 (teto 10), agente no máximo 2 vezes na mesma cadeia, até 20 processos por árvore; quem conta é o código.
5. Nada de pular permissões por padrão, sem comando para o agente desligar o bloqueio.
6. Teste real liberado com o Claude (haiku, até US$ 0,20 por sessão) e com o Codex (o usuário autorizou).

Para retomar: rodar o roteiro `workflow-implementacao.js` pela ferramenta Workflow (ajustar `const PW` para a pasta onde o Playwright estiver instalado).

## Depois

- Deploy em `https://agentis.blackred.com.br` na Vagner-VM (Ubuntu 20.04, Docker, nginx no host em 80/443, Cloudflare na frente, disco em 94%). Apps em container presos a `127.0.0.1`, nginx como proxy. Mostrar o plano e pedir ok antes de mexer na VM e na Cloudflare.
- Política de privacidade e termos, para publicar o app do Google.
- Pan com 150 nós ficou lento (16 fps no headless), registrado no B-15.
- CI do GitHub precisa subir Postgres para os testes da API.
