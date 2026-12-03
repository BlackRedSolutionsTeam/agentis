# Agentis

Site com um canvas de nós para criar times de agentes de IA. Agentes e skills são nós; uma ligação agente → skill significa "este agente acessa esta skill", e uma delegação agente → agente significa "este agente aciona aquele": um orquestrador chama sub-agentes, que podem chamar outros sub-agentes. Interface em português do Brasil. Roda só no navegador (sem app desktop).

- Cada pessoa tem conta (e-mail e senha, Google ou GitHub) e os workflows ficam guardados no servidor. Depois do login, o painel lista os workflows com miniatura do grafo: criar, abrir, renomear, duplicar, excluir (com desfazer), buscar e ordenar.
- No canvas, agentes e skills têm nome, descrição, instruções em Markdown e arquivos de apoio. O papel do agente (Orquestrador, Sub-agente ou Agente) é derivado das ligações.
- Soltar a linha de conexão no vazio abre o menu "Novo sub-agente" / "Nova skill", que cria o nó ali já ligado.
- Um servidor MCP deixa Claude Code, Cursor, Codex e Claude Desktop montar os fluxos por conversa. Se o workflow estiver aberto no canvas, a mudança da IA aparece ao vivo.
- Pelo mesmo servidor MCP, cada workflow vira uma skill do Claude Code (`/agentis:<workflow>`), sem exportar arquivo nenhum.

## Endereços

Tudo em `https://agentis.blackred.com.br`:

- `/` e `/docs`: site público (`apps/site`, Astro) com a landing e a documentação.
- `/app` e as telas de login: o app (`apps/web`).
- `/api`: a API (inclusive o MCP em `/api/mcp`).

Rode o site local com `npm run dev:site` (http://localhost:4321).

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

### Ativar o captcha (Cloudflare Turnstile)

Login, cadastro e "Esqueci a senha" pedem o Turnstile quando `TURNSTILE_SITE_KEY` e `TURNSTILE_SECRET_KEY` estão no `.env` (só uma das duas impede a API de subir). Sem elas, o captcha fica desligado. Crie o widget no painel da Cloudflare, em Turnstile, com o hostname de produção. Em dev, use as chaves de teste da Cloudflare, que sempre passam: `TURNSTILE_SITE_KEY=1x00000000000000000000AA` e `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA`. Em produção a API também confere se o token foi emitido para o hostname de `WEB_ORIGIN`.

### Problemas comuns

- Porta 5432 ocupada: pare o outro Postgres ou mude a porta no `compose.yaml` e no `.env`.
- Porta 3000 ou 5173 em uso: o Vite não troca de porta (`strictPort`). Se aparecer "Found another Vite dev process", há um `vite` antigo rodando neste projeto; encerre-o.
- `Cannot connect to the Docker daemon`: abra o Docker Desktop.
- Login bloqueado com 429 em dev: o limite de tentativas por IP é compartilhado, porque tudo chega pelo proxy do Vite como `127.0.0.1`. Espere o `Retry-After`.

## Comandos

| Comando                | O que faz                                                                 |
| ---------------------- | ------------------------------------------------------------------------- |
| `npm run dev`          | Banco, migrations, API e app juntos.                                      |
| `npm run db:up`        | Sobe só o Postgres 18 (porta 5432, volume `agentis-db`).                  |
| `npm run db:down`      | Para o Postgres (os dados ficam no volume).                               |
| `npm run db:migrate`   | Aplica as migrations do Drizzle (`apps/api/drizzle`).                     |
| `npm run db:generate`  | Gera uma migration nova a partir do schema.                               |
| `npm run db:seed`      | Cria o usuário de demonstração e dois workflows de exemplo (idempotente). |
| `npm run db:reset`     | Recria o schema do banco do zero, reaplica as migrations e semeia.        |
| `npm test`             | Sobe o banco e roda os testes de todos os pacotes (vitest, com projetos). |
| `npm run test:unit`    | Core e web, sem Docker.                                                   |
| `npm run typecheck`    | TypeScript estrito (`tsc -b` com project references).                     |
| `npm run lint`         | ESLint (inclui as regras de importação por pacote).                       |
| `npm run format:check` | Prettier (`npm run format` corrige).                                      |
| `npm run build`        | Gera o site em `apps/web/dist` e a API em `apps/api/dist`.                |
| `npm run check`        | Typecheck, lint, format:check, test e build. É o portão do PR.            |

Os testes da API usam o Postgres real (`DATABASE_URL_TEST`, banco `agentis_test`).

## Como usar

1. Crie a conta, confirme o e-mail pelo link do console da API e entre. O painel abre vazio, com "Criar primeiro workflow" e "Carregar exemplo".
2. Crie um workflow e crie agentes (`A`) e skills (`S`) pela dock ou pelo teclado. Preencha o inspetor: nome, descrição ("quando usar"), instruções em Markdown e, na skill, arquivos de apoio.
3. Ligue um agente a uma skill arrastando do círculo da direita do agente até a skill. Arraste de um agente a outro para delegar: o de origem vira Orquestrador e o de destino, Sub-agente (e pode delegar também). Solte no vazio para criar um sub-agente ou uma skill já ligados. A aba "Equipe" do inspetor faz o mesmo sem arrastar.
4. Tudo é salvo sozinho no servidor (chip "Salvo na nuvem" na barra). O botão "Painel" volta à lista.
5. O botão Problemas lista o que falta preencher (erros) e o que merece atenção (avisos, como uma cadeia de delegação funda). Nada impede o salvamento.
6. Para usar o time na IA, conecte o MCP (próxima seção) e chame o workflow como skill.

## Conectar IA (MCP)

A API tem um servidor MCP em `http://localhost:3000/api/mcp` (Streamable HTTP). Com ele, Claude Code, Cursor, Codex e Claude Desktop montam os seus workflows por conversa: criam agentes, skills, ligações e a cadeia orquestrador, sub-agentes, sub-agentes de sub-agentes, e validam o resultado.

1. Entre no app, abra Conta, "Conectar IA", crie um token (nome, validade e escopo: só leitura ou leitura e escrita) e copie-o; ele aparece uma única vez.
2. Guarde o token numa variável (`export AGENTIS_TOKEN=agt_...`) e conecte o cliente.

```bash
claude mcp add --transport http --scope user agentis http://localhost:3000/api/mcp \
  --header "Authorization: Bearer $AGENTIS_TOKEN"
```

Codex (`~/.codex/config.toml`): `[mcp_servers.agentis]` com `url` e `bearer_token_env_var = "AGENTIS_TOKEN"`. Cursor (`.cursor/mcp.json`) e Claude Desktop (ponte `mcp-remote`) têm trechos prontos na página "Conectar IA" e em [docs/mcp.md](docs/mcp.md), que também lista as 29 ferramentas, o recurso `agentis://guide`, o prompt `build_agent_team` e os erros.

3. Peça à IA, por exemplo: "monte um time de revisão de código com um orquestrador e dois sub-agentes". Se o workflow estiver aberto no canvas, as mudanças aparecem ao vivo.

### Usar o workflow como skill

Cada workflow com pelo menos um agente aparece no menu `/` do Claude Code (2.1.332 ou posterior) como skill do servidor `agentis`:

| Conexão                             | Skill                           |
| ----------------------------------- | ------------------------------- |
| Com o cabeçalho `X-Agentis-Project` | `/agentis:<workflow>`           |
| Sem o cabeçalho                     | `/agentis:<projeto>-<workflow>` |

Para ver só os workflows de um projeto (id, nome ou slug), conecte com o cabeçalho:

```bash
claude mcp add --transport http --scope user agentis http://localhost:3000/api/mcp \
  --header "Authorization: Bearer $AGENTIS_TOKEN" --header "X-Agentis-Project: vendas"
```

A sessão assume o agente de entrada e aciona os sub-agentes conforme o mapa de delegação. Nomes, limites (100 skills, 100 KB por arquivo, 400 KB por skill) e disponibilidade: [docs/mcp.md](docs/mcp.md#workflows-como-skills-agentisnome).

Não commite arquivos de configuração com o token (`.mcp.json`, `.cursor/mcp.json`): use a variável de ambiente. Revogue o token na mesma página quando não precisar mais.

## Comunidade

Qualquer workflow com pelo menos um agente pode ser compartilhado com a comunidade (menu do card ou barra do editor). Quem tem conta o encontra na página Comunidade (`/app/comunidade`) ou pelo link, dá estrela e importa uma cópia para um dos seus projetos. A cópia é só leitura e recebe as atualizações do original enquanto ele estiver compartilhado; "Desvincular para editar" a torna um workflow comum. Se o dono parar de compartilhar, as cópias ficam como estavam. Tudo do workflow (instruções, skills e arquivos) fica visível para quem tem conta: não ponha segredos. Regras: RN-49 a RN-53; rotas em [docs/api.md](docs/api.md#comunidade).

## Atalhos do canvas

`⌘S` salvar agora · `⌘Z` e `⇧⌘Z` desfazer e refazer · `⌘D` duplicar · `⌘A` selecionar tudo · `A` e `S` criar agente e skill · `C` ligar skill · `L` organizar · `F` ajustar à tela · `?` lista completa. No painel: `N` novo workflow, `/` busca, `F2` renomear, `Delete` excluir.

## Onde ficam os dados

No Postgres (`workflows`, `users`, `sessions`, `accounts`, `verifications`, `mcp_tokens` e `rate_limits`). O workflow é um documento JSONB mais colunas de resumo. Cada usuário só acessa os próprios. As preferências de efeitos ficam no `localStorage` do navegador (chaves `agentis:v1:<chave>`).

## Formato do documento

O documento do workflow é JSON versionado (`format: "agentis.agent"`, `version: 4`) com agentes, skills, ligações, delegações, posições no canvas e metadados. Documentos de versões antigas são migrados na leitura. Especificação, política de versão e migração em [docs/formato-agent.md](docs/formato-agent.md).

## Documentação

- [ARCHITECTURE.md](ARCHITECTURE.md): pastas, onde colocar cada coisa e regras de importação.
- [BACKLOG.md](BACKLOG.md): itens com critérios e status.
- [docs/regras-de-negocio.md](docs/regras-de-negocio.md): RN-01 a RN-53 e a máquina de estados do salvamento.
- [docs/api.md](docs/api.md): contrato da API REST, erros e tempo real.
- [docs/mcp.md](docs/mcp.md): servidor MCP (conexão por cliente, workflows como skills, ferramentas, erros, segurança).
- [docs/MOTION.md](docs/MOTION.md): tokens e padrões de movimento.
- [docs/formato-agent.md](docs/formato-agent.md): schema, versões e migração do documento do workflow.

## Licença

Código aberto para uso não comercial, com créditos obrigatórios a Vagner Araújo (BlackRed). Comercializar (vender, oferecer como serviço pago, embutir em produto pago) exige pedir antes ao autor e ter autorização por escrito. Texto completo em [LICENSE](LICENSE). Veja também [CONTRIBUTING.md](CONTRIBUTING.md) e [SECURITY.md](SECURITY.md).
