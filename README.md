# Agentis

Site com um canvas de nós para criar times de agentes de IA. Agentes e skills são nós; uma ligação agente → skill significa "este agente acessa esta skill", e uma delegação agente → agente significa "este agente aciona aquele": um orquestrador chama sub-agentes, que podem chamar outros sub-agentes. Interface em português do Brasil. Roda só no navegador (sem app desktop).

- Cada pessoa tem conta (e-mail e senha, Google ou GitHub) e os workflows ficam guardados no servidor. Depois do login, o painel lista os workflows com miniatura do grafo: criar, abrir, renomear, duplicar, excluir (com desfazer), importar `.agent`, exportar, buscar e ordenar.
- No canvas, agentes e skills têm nome, descrição, instruções em Markdown e arquivos de apoio. O papel do agente (Orquestrador, Sub-agente ou Agente) é derivado das ligações.
- Soltar a linha de conexão no vazio abre o menu "Novo sub-agente" / "Nova skill", que cria o nó ali já ligado.
- Exporta um `.agent` (JSON versionado, reimportável) e um `.zip` para Claude Code, Codex + AGENTS.md, Cursor e Gemini CLI, com a delegação funcionando em qualquer destino e o runtime do quadro de coordenação.
- Um servidor MCP deixa Claude Code, Cursor, Codex e Claude Desktop montar os fluxos por conversa. Se o workflow estiver aberto no canvas, a mudança da IA aparece ao vivo.

## Requisitos

- Node 26 (`.nvmrc`) e npm.
- Docker (Docker Desktop ou Engine) para o Postgres local.

## Rodar do zero

```bash
docker --version
cp .env.example .env
npm install
npm run db:reset
npm run dev
```

1. `cp .env.example .env` cria as variáveis. O `.env.example` já traz um segredo de desenvolvimento (`dev-only-...`), então o clone roda sem editar nada. Em produção o boot falha com esse segredo e com o mailer `console`.
2. `npm run db:reset` sobe o Postgres 18 (`docker compose`), recria o schema, aplica as migrations e semeia o usuário de demonstração.
3. `npm run dev` sobe o banco (se estiver parado), aplica as migrations e inicia a API (http://127.0.0.1:3000) e o app (http://localhost:5173). O Vite encaminha `/api` para a API, então o navegador só fala com a porta 5173 e o cookie de sessão fica same-site, sem CORS.

Abra http://localhost:5173 (em dev, http://127.0.0.1:5173 também é aceito pela API; em produção só a origem exata de `WEB_ORIGIN`). Para ver o painel já com dados, entre com o usuário de demonstração (só existe depois do `db:seed` ou `db:reset`): `demo@agentis.test` e senha `agentis-demo`. Ou crie uma conta em "Criar conta".

### E-mails em desenvolvimento

Verificação de e-mail e recuperação de senha não enviam e-mail de verdade em dev: o link aparece no terminal da API (linhas `[dev-mail] Link: ...`). O e-mail precisa estar verificado para entrar. O envio fica atrás da interface `Mailer` (`apps/api/src/mail`), para trocar por um provedor real depois.

### Ativar Google e GitHub

Os botões ficam desativados (com dica) até o par de chaves estar no `.env`; reinicie a API depois de preencher.

| Provedor | Onde criar                                                                    | Variáveis                                  |
| -------- | ----------------------------------------------------------------------------- | ------------------------------------------ |
| Google   | Google Cloud Console, APIs e serviços, Credenciais, ID do cliente OAuth (Web) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| GitHub   | GitHub, Settings, Developer settings, OAuth Apps, New OAuth App               | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` |

URL de retorno (callback) em cada provedor, com `BETTER_AUTH_URL` como base: `http://localhost:5173/api/auth/callback/google` e `http://localhost:5173/api/auth/callback/github`. Em produção, troque pelo domínio público. Cada provedor só liga com o par completo.

### Problemas comuns

- Porta 5432 ocupada: pare o outro Postgres ou mude a porta no `compose.yaml` e no `.env`.
- Porta 3000 ou 5173 em uso: o Vite não troca de porta (`strictPort`). Se aparecer "Found another Vite dev process", há um `vite` antigo rodando neste projeto; encerre-o.
- `Cannot connect to the Docker daemon`: abra o Docker Desktop.
- Login bloqueado com 429 em dev: o limite de tentativas por IP é compartilhado, porque tudo chega pelo proxy do Vite como `127.0.0.1`. Espere o `Retry-After`.

## Comandos

| Comando                | O que faz                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| `npm run dev`          | Banco, migrations, API e app juntos.                                                         |
| `npm run db:up`        | Sobe só o Postgres 18 (porta 5432, volume `agentis-db`).                                     |
| `npm run db:down`      | Para o Postgres (os dados ficam no volume).                                                  |
| `npm run db:migrate`   | Aplica as migrations do Drizzle (`apps/api/drizzle`).                                        |
| `npm run db:generate`  | Gera uma migration nova a partir do schema.                                                  |
| `npm run db:seed`      | Cria o usuário de demonstração e dois workflows de exemplo (idempotente).                    |
| `npm run db:reset`     | Recria o schema do banco do zero, reaplica as migrations e semeia.                           |
| `npm test`             | Sobe o banco e roda os testes de todos os pacotes (vitest, com projetos).                    |
| `npm run test:unit`    | Core, runtime e web, sem Docker.                                                             |
| `npm run test:real`    | Opcional: sessões reais do Claude e do Codex (gasta tokens, ver docs/delegacao-e-quadro.md). |
| `npm run typecheck`    | TypeScript estrito (`tsc -b` com project references).                                        |
| `npm run lint`         | ESLint (inclui as regras de importação por pacote).                                          |
| `npm run format:check` | Prettier (`npm run format` corrige).                                                         |
| `npm run build`        | Gera o site em `apps/web/dist` e a API em `apps/api/dist`.                                   |
| `npm run check`        | Typecheck, lint, format:check, test e build. É o portão do PR.                               |

Os testes da API usam o Postgres real (`DATABASE_URL_TEST`, banco `agentis_test`).

## Como usar

1. Crie a conta, confirme o e-mail pelo link do console da API e entre. O painel abre vazio, com "Criar primeiro workflow" e "Carregar exemplo".
2. Crie um workflow e crie agentes (`A`) e skills (`S`) pela dock ou pelo teclado. Preencha o inspetor: nome, descrição ("quando usar"), instruções em Markdown e, na skill, arquivos de apoio.
3. Ligue um agente a uma skill arrastando do círculo da direita do agente até a skill. Arraste de um agente a outro para delegar: o de origem vira Orquestrador e o de destino, Sub-agente (e pode delegar também). Solte no vazio para criar um sub-agente ou uma skill já ligados. A aba "Equipe" do inspetor faz o mesmo sem arrastar.
4. Tudo é salvo sozinho no servidor (chip "Salvo na nuvem" na barra). O botão "Painel" volta à lista.
5. Exporte com `⌘E` ou pelo botão Exportar. O botão Problemas lista o que falta; erros impedem o `.zip`, avisos não (por exemplo, cadeia de delegação mais funda que o destino aguenta).

## Exportar e importar

| Ação                       | Como                                                                                                                                                                                                        |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.zip` para projeto        | No canvas (`⌘E`) ou no menu do card no painel. Marque os destinos, confira a prévia da árvore e os avisos, escolha o nome e salve. A escolha de destinos é lembrada.                                        |
| `.agent` (backup editável) | `⇧⌘S` no canvas, ou a aba ".agent" do diálogo de exportação. Guarda agentes, skills, ligações, delegações e posições.                                                                                       |
| Importar `.agent`          | No painel: botão "Importar .agent" ou arrastar o arquivo (cria um workflow novo). No canvas: botão Importar, `⌘O` ou arrastar (novo workflow ou substituir o aberto). Arquivo inválido mostra os problemas. |

### Usar o `.zip` em cada IA

Descompacte o zip **na raiz do projeto**. Ele nunca cria `README.md`; a explicação fica em `.agentis/LEIA-ME.md` e o `.agent` vai em `.agentis/<workflow>.agent` (reimportável no Agentis).

| Destino           | O que é criado                                                   | Como usar                                                                                                       |
| ----------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Claude Code       | `.claude/agents/*.md`, `.claude/skills/*/SKILL.md`, `CLAUDE.md`  | Abra o projeto no Claude Code. Os subagentes aparecem em `/agents`; cada um já carrega as skills ligadas a ele. |
| Codex + AGENTS.md | `.codex/agents/*.toml`, `.agents/skills/*/SKILL.md`, `AGENTS.md` | Abra o projeto no Codex. O `AGENTS.md` é lido na raiz; as skills ficam em `.agents/skills`.                     |
| Cursor            | `.cursor/agents/*.md`, `.agents/skills/*/SKILL.md`, `AGENTS.md`  | Abra a pasta no Cursor. O `AGENTS.md` e os agentes entram como contexto do projeto.                             |
| Gemini CLI        | `.gemini/agents/*.md`, `.agents/skills/*/SKILL.md`, `GEMINI.md`  | Rode `gemini` na raiz do projeto. O `GEMINI.md` é carregado como contexto.                                      |

Se o projeto já tem `CLAUDE.md`, `AGENTS.md` ou `GEMINI.md`, o arquivo do zip traz o índice dentro de `<!-- agentis:begin -->` e `<!-- agentis:end -->`: copie esse bloco para o seu arquivo e, nas próximas exportações, troque só o bloco.

Delegação: o fluxo de agentes funciona em qualquer destino, sem aviso de limite. O padrão é o despacho central (a sessão principal aciona todos os agentes); no modo "Sessões novas" cada delegação abre uma sessão nova da CLI e a cadeia pode ter até 10 níveis (padrão 5, contados pelo runtime). O zip traz o runtime do quadro de coordenação (`.agentis/`), que reserva arquivos, grava a linha de base do `git status` e acusa edição alheia. O que cada ferramenta bloqueia, detecta ou só pede por protocolo está em [docs/delegacao-e-quadro.md](docs/delegacao-e-quadro.md) e em [docs/exportacao.md](docs/exportacao.md).

## Conectar IA (MCP)

A API tem um servidor MCP em `http://localhost:3000/api/mcp` (Streamable HTTP). Com ele, Claude Code, Cursor, Codex e Claude Desktop montam os seus workflows por conversa: criam agentes, skills, ligações e a cadeia orquestrador, sub-agentes, sub-agentes de sub-agentes, validam e preveem a exportação.

1. Entre no app, abra Conta, "Conectar IA", crie um token (nome, validade e escopo: só leitura ou leitura e escrita) e copie-o; ele aparece uma única vez.
2. Guarde o token numa variável (`export AGENTIS_TOKEN=agt_...`) e conecte o cliente.

```bash
claude mcp add --transport http --scope user agentis http://localhost:3000/api/mcp \
  --header "Authorization: Bearer $AGENTIS_TOKEN"
```

Codex (`~/.codex/config.toml`): `[mcp_servers.agentis]` com `url` e `bearer_token_env_var = "AGENTIS_TOKEN"`. Cursor (`.cursor/mcp.json`) e Claude Desktop (ponte `mcp-remote`) têm trechos prontos na página "Conectar IA" e em [docs/mcp.md](docs/mcp.md), que também lista as 29 ferramentas, o recurso `agentis://guide`, o prompt `build_agent_team` e os erros.

3. Peça à IA, por exemplo: "monte um time de revisão de código com um orquestrador e dois sub-agentes". Se o workflow estiver aberto no canvas, as mudanças aparecem ao vivo.

Não commite arquivos de configuração com o token (`.mcp.json`, `.cursor/mcp.json`): use a variável de ambiente. Revogue o token na mesma página quando não precisar mais.

## Atalhos do canvas

`⌘S` salvar agora · `⌘E` exportar · `⇧⌘S` salvar `.agent` · `⌘O` importar · `⌘Z` e `⇧⌘Z` desfazer e refazer · `⌘D` duplicar · `⌘A` selecionar tudo · `A` e `S` criar agente e skill · `C` ligar skill · `L` organizar · `F` ajustar à tela · `?` lista completa. No painel: `N` novo workflow, `/` busca, `F2` renomear, `Delete` excluir.

## Onde ficam os dados

No Postgres (`workflows`, `users`, `sessions`, `accounts`, `verifications`, `mcp_tokens` e `rate_limits`). O workflow é um documento JSONB no formato `.agent` mais colunas de resumo. Cada usuário só acessa os próprios. As preferências de efeitos e os destinos de exportação ficam no `localStorage` do navegador (chaves `agentis:v1:<chave>`); workflows antigos que estavam no `localStorage` são oferecidos para importação na primeira vez que o painel abre.

## Formato `.agent`

JSON UTF-8 versionado (`format: "agentis.agent"`, `version: 2`) com agentes, skills, ligações, delegações, posições no canvas e metadados. Arquivos v1 (sem delegações) continuam importando e são migrados. Especificação, política de versão e migração em [docs/formato-agent.md](docs/formato-agent.md).

## Documentação

- [ARCHITECTURE.md](ARCHITECTURE.md): pastas, onde colocar cada coisa e regras de importação.
- [BACKLOG.md](BACKLOG.md): itens com critérios e status.
- [docs/regras-de-negocio.md](docs/regras-de-negocio.md): RN-01 a RN-29 e a máquina de estados do salvamento.
- [docs/api.md](docs/api.md): contrato da API REST, erros e tempo real.
- [docs/mcp.md](docs/mcp.md): servidor MCP (conexão por cliente, ferramentas, erros, segurança).
- [docs/MOTION.md](docs/MOTION.md): tokens e padrões de movimento.
- [docs/formato-agent.md](docs/formato-agent.md): especificação do `.agent`.
- [docs/exportacao.md](docs/exportacao.md): o que cada destino recebe e como a delegação é exportada.
- [docs/delegacao-e-quadro.md](docs/delegacao-e-quadro.md): guia do usuário para delegação e quadro de coordenação.
