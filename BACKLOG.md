# Backlog

Itens em ordem de construção. Todo item com tela segue `docs/MOTION.md` e é julgado pelo `zero-to-sys-frontend` antes de fechar.

Status: `feito`, `parcial` (o que já existe e o que falta), `a fazer`.

## B-01 Esqueleto do app web

Como dev, quero o projeto criado e rodando para construir em cima.

- Dado o repositório novo, quando rodo `npm run check`, então typecheck, lint, format:check, test e build passam.
- Quando rodo `npm run dev`, então o app abre no navegador, escuro, sem flash branco.
- Existem `README.md`, `ARCHITECTURE.md`, `BACKLOG.md`, `docs/MOTION.md` e `docs/regras-de-negocio.md`, e as dependências estão no `package.json`.

Status: feito. O Agentis roda só no navegador.

## B-02 Primeiro workspace salvo de ponta a ponta

Como usuário, quero criar um workspace e reencontrá-lo ao reabrir o app.

- Dado uma conta sem workflows, quando entro no painel, então vejo o estado vazio com "Novo workflow", "Time de exemplo" e "Importar .agent".
- Quando crio "Meu time", então o editor abre e, depois de recarregar a página, o card "Meu time" aparece no painel com data de atualização.
- O documento salvo passa em `parseAgentFile` (a API valida com o mesmo schema do core).
- Testes: `slugify`, schema, `serializeAgentFile` e `parseAgentFile` sem perda, e a API com Postgres real (criar, ler, salvar com `revision`).

Status: feito. Substituído pelo B-21 e B-22: o workflow é criado no painel, salvo na API e reaberto depois de recarregar.

## B-03 Agente no canvas

Como usuário, quero criar, mover e editar agentes no canvas.

- Quando aperto `A`, então nasce um nó "Novo agente" animado no centro da área visível e o inspetor abre com o foco no nome.
- Quando edito o nome para "Revisor de Código", então o slug criado é `revisor-de-codigo`. Renomear depois não muda o slug.
- Quando arrasto o nó e reabro o app, então ele está na nova posição.
- Slug inválido ou repetido mostra erro no campo e não é aplicado.

Status: feito. Enquanto o slug ainda é `novo-agente` (com ou sem número), sair do campo Nome o regenera do nome novo, uma vez (`slugAfterRename`, com teste do fluxo). Slug que o usuário já mexeu não é tocado.

## B-04 Skill no canvas

Mesmos critérios do B-03 para a skill (tecla `S`), com o visual de nó próprio.

Status: substituído pelo B-38. A skill saiu do canvas e vive na biblioteca lateral; a tecla `S` continua criando uma skill. O slug segue o nome ao sair do campo enquanto for `nova-skill`.

## B-05 Ligação com energia

Como usuário, quero ligar um agente às skills e ver a energia fluir.

- Quando arrasto do conector do agente até uma skill, então a aresta é criada com um pulso de entrada e partículas que correm do agente para a skill.
- Quando tento agente para agente, skill para skill ou uma ligação repetida, então nada é criado e o feedback aparece (conector vermelho ou toast "Já ligados").
- Uma skill pode ser ligada a 3 agentes. Selecionar a aresta e apertar `Delete` remove a ligação com fade.
- Com `prefers-reduced-motion` ou a preferência "reduzido", não há partículas: só o brilho estático e uma pulsação de opacidade lenta.
- Testes de `connectionRules` (validar e normalizar).

Status: substituído pelo B-38. A ligação não é mais aresta no canvas: vira chip no card do agente.

## B-06 Editor Markdown

Como usuário, quero escrever as instruções em Markdown com pré-visualização.

- Quando clico em "Editar instruções", então abre um modal em tela cheia (escala 0,98 e fade) com Editar e Visualizar. `Esc` fecha e o conteúdo fica salvo.
- A pré-visualização mostra GFM (tabelas, listas de tarefa) e não executa HTML.
- Contador de caracteres e de linhas; aviso acima de 500 linhas em skill.

Status: feito. O editor é um `textarea` mono com prévia (react-markdown), nos modos Editar, Dividir e Prévia, dentro do inspetor (sem modal de tela cheia).

## B-07 Campos avançados e escolha de skills

Como usuário, quero configurar o modelo, as ferramentas, a cor e o ícone, e ligar skills sem arrastar.

- Cor (8 opções) e ícone (24 opções) mudam o nó na hora, com transição.
- As ferramentas entram como chips: `Enter` adiciona, vírgula é recusada, repetida é ignorada (regra em `toolsRules.ts`, com teste).
- A lista "Skills" do inspetor tem caixas de seleção que criam e removem ligações, com o mesmo efeito do arrasto.
- "Nova skill ligada" cria a skill à direita do agente, já ligada.

Status: feito.

## B-08 Arquivos de apoio da skill

Como usuário, quero anexar arquivos de texto à skill.

- Quando adiciono `references/guia.md` com conteúdo, então ele aparece na lista e é salvo.
- Caminhos `../x`, `/x`, `SKILL.md`, `.oculto` e repetidos, mesmo com outra caixa, são recusados com a mensagem da RN-14.
- Renomear e excluir o arquivo funcionam e são desfeitos com `Cmd+Z`.

Status: feito.

## B-09 Exclusão segura e desfazer

Como usuário, quero excluir sem medo de perder o trabalho.

- Excluir uma skill ligada a 2 agentes pede confirmação listando os agentes. Confirmar remove a skill e as 2 ligações.
- O toast "Desfazer" restaura tudo por 6 s. `Cmd+Z` e `Cmd+Shift+Z` andam pelo histórico de até 100 passos.
- Arrastar um nó vira um passo só de desfazer.
- Testes de `workspaceOps` (cascata) e do histórico.

Status: feito. O "Desfazer" do toast só desfaz se nada mudou depois da exclusão (`revision` do store); senão avisa para usar `⌘Z`. Delete repetido ou segurado roda uma exclusão só e não empilha passo vazio; `commit` ignora conteúdo igual. Testes em `canvasActions.test.ts` e `workspaceStore.test.ts`. O clique no item do painel que centraliza e foca o campo (acima) segue sem teste automático: precisa de e2e no navegador, que o projeto ainda não tem.

## B-10 Painel de validação

Como usuário, quero saber o que falta antes de exportar.

- O botão "Problemas (N)" na barra superior abre a lista de erros e avisos (RN-03 a RN-15).
- O clique num item seleciona o nó, centraliza a tela nele com animação e foca o campo.
- O nó com erro mostra um selo vermelho; com aviso, um selo âmbar.
- Testes de `validateWorkspace` cobrindo cada código.

Status: feito.

## B-11 Salvar e importar `.agent`

Como usuário, quero levar meu workspace em um arquivo e abri-lo de novo.

- `Cmd+Shift+S` baixa o arquivo `<slug-do-workspace>.agent`. O arquivo passa no schema v1.
- Importar esse arquivo pelo painel cria um workflow novo, idêntico em agentes, skills, ligações e posições, com id novo. No editor, importar substitui o workflow aberto, com confirmação e desfazer.
- Arquivo com JSON quebrado, com outro `format`, com `version: 99`, com uma ligação para um agente inexistente ou acima de 20 MB mostra a mensagem certa e não cria nada.
- Importar funciona pelo input de arquivo e arrastando o arquivo para a página.
- Testes: fixtures válidas e inválidas, e a cadeia de migração com uma v0 fictícia.

Status: feito. `⇧⌘S` abre o diálogo de exportação no modo `.agent`; importar por botão, `⌘O` e arrastar, com escolha entre novo workspace e substituir (com confirmação e desfazer). Verificado no navegador.

## B-12 Exportar `.zip` para o Claude Code

Como usuário, quero um zip pronto para extrair na raiz do meu projeto.

- Com o destino Claude Code, o zip contém `.claude/agents/<slug>.md` (frontmatter com `skills:` dos slugs ligados), `.claude/skills/<slug>/SKILL.md` e arquivos de apoio, `.agentis/<slug>.agent` e `.agentis/LEIA-ME.md`.
- O frontmatter gerado é YAML válido (o teste faz parse com `yaml`).
- Dois exports do mesmo workspace geram o mesmo conteúdo, exceto as datas.
- A exportação fica bloqueada enquanto houver erro de validação.

Status: feito. Lógica em `packages/core/src/export` e `apps/web/src/features/export`, diálogo com prévia da árvore, avisos e animação de sucesso; zip de 31 arquivos conferido no navegador (31 entradas).

## B-13 Destinos Codex + AGENTS.md, Cursor e Gemini CLI

Como usuário, quero escolher os destinos.

- Codex: `AGENTS.md`, `.codex/agents/<slug>.toml` (TOML válido, testado com `smol-toml`) e `.agents/skills/...`.
- Cursor: `.cursor/agents/<slug>.md` e `.agents/skills/...`.
- Gemini CLI: `.gemini/agents/<slug>.md` com `kind: local` e `.agents/skills/...`.
- Com vários destinos, `.agents/skills` aparece uma vez só. Dois conteúdos diferentes no mesmo caminho fazem o teste falhar.
- O diálogo lembra os últimos destinos escolhidos (`settings.exportTargets`).

Status: feito. Os quatro destinos no diálogo; a escolha é lembrada em `settings.exportTargets` e volta depois de recarregar.

## B-14 Gestão de workspaces

Como usuário, quero organizar vários workflows.

- Renomear, duplicar e excluir (com confirmação e Desfazer de 8 s) pelo card do painel.
- Voltar ao painel grava antes de sair; se a gravação falhar, o app pergunta antes de descartar.
- O painel reflete na hora o que foi salvo no editor (nome, contagens, miniatura e data).

Status: feito, no painel (B-22). Substitui o seletor de workspace na barra e o índice local do modelo antigo. Testes: `useWorkflowActions.test.tsx` (excluir, Desfazer, erro com rollback), `useLeaveGuard.test.tsx` e `leaveGuard.test.ts`, `workflowSync.test.ts` (resumo devolvido pelo salvamento).

## B-15 Acabamento de motion e desempenho

Como usuário, quero o app fluido e bonito.

- Transição Início e Editor em crossfade; toasts entram e saem; menus e popovers saem do botão que os abriu; painel de atalhos (`?`).
- Preferência "Efeitos: completo ou reduzido" em settings.
- Com 150 nós e 300 arestas no navegador, arrastar e dar zoom ficam fluidos. Partículas somem com zoom abaixo de 0,5 ou com mais de 150 arestas visíveis.
- Toda tela foi conferida com `prefers-reduced-motion: reduce`.

Status: parcial. Tokens, transições de todas as camadas, preferência de energia e movimento reduzido prontos. A energia cai para "baixa" com zoom abaixo de 0,5 e desliga abaixo de 0,35; o orçamento de 120 cometas é dividido entre as arestas visíveis (zero acima de 120). "Desligada" no app também para as animações CSS (`html[data-motion]`). Os nós só re-renderizam quando mudam de fato (`buildNodes` reaproveita, `stableIssues` mantém o mapa). Sem `backdrop-filter` nem `drop-shadow`; o varrido da seleção gira por `transform`. O bundle principal ficou em 863 kB (editor, Markdown e diálogo de exportar em chunks lazy; o chunk do editor é pré-carregado ao passar o mouse no card e quando o painel fica ocioso). Medido em 2026-11-30 (Chromium headless, renderização por software, 1440x900, 50 agentes, 100 skills, 300 ligações e 49 delegações): arrastar nó 34 fps, zoom 42 fps e pan com a roda 16 fps (p95 de 233 ms), contra 61, 58 e 47 fps no exemplo de 7 nós. O pan com 150 nós não está fluido; falta achar o custo (re-render por movimento com `onlyRenderVisibleElements` ou as 349 arestas animadas) e repetir a medição numa GPU real.

## B-16 Build local

Removido em 2026-11-30 junto com o app desktop: o Agentis roda só no navegador, e `npm run build` gera o site em `dist/`.

## B-17 Delegação entre agentes no canvas

Como usuário, quero ligar um agente orquestrador aos sub-agentes dele e ver quem aciona quem.

- O nó do agente tem handle de entrada à esquerda e de saída à direita. Arrastar da saída de A para B cria a delegação: energia em chevrons, seta no destino e cor de A para a de B. O selo de A vira "Orquestrador" e o de B "Sub-agente", com transição.
- A para A e skill para skill deixam o conector vermelho e não criam nada. Repetir A para B mostra o toast "Já delega".
- Criar B para A com A para B existindo cria a aresta, as duas ficam âmbar e "Problemas" mostra o ciclo (RN-23). Com a cadeia A, B, C, "Problemas" nomeia Cursor, Gemini CLI e Codex; com 4 agentes nomeia também o Claude Code. (O critério de Problemas com Cursor, Gemini e Codex foi substituído pela B-33: não há mais aviso de limite por destino.)
- Selecionar a aresta e apertar `Delete` remove a delegação com fade; desfazer restaura.
- Excluir um agente com delegações pede confirmação com "Delega para" e "Acionado por"; confirmar remove as delegações e desfazer restaura tudo.
- O inspetor tem a aba "Equipe" com contador, as listas "Delega para" e "Acionado por" (caixas que criam e removem delegações, com aviso de ciclo na opção) e o selo do papel no cabeçalho.
- Um `.agent` v1 importa, vira v2 com `delegations: []` e o diálogo avisa a migração. Um v2 com delegação órfã, repetida ou para o próprio agente mostra a mensagem certa e não cria nada.
- Com movimento reduzido a aresta de delegação fica estática, com seta e pulso lento de opacidade.
- O exemplo traz Coordenador, que delega para Revisor de Código e Redator Técnico, e o Revisor delega para o Analista de Testes (orquestrador, sub e sub do sub).
- Testes: `delegation.test.ts`, `ops/delegations.test.ts`, `workspaceOps`, `compositeOps`, `validateWorkspace`, migração v1 para v2 com fixture, `layout.test.ts`, `connectionRules`, `graph`, `canvasActions`, `workspaceStore`.

Status: feito. Conferido no navegador em 2026-11-30 (Chromium via Playwright, 1600x1000): selo, aresta com seta e energia, ciclo e profundidade em "Problemas". Falta o `zero-to-sys-frontend` julgar o movimento do selo, da aresta e do menu.

## B-18 Criar sub-agente pelo gesto e pelo inspetor

- Soltar a linha da saída de um agente no vazio abre um menu animado no ponto com "Novo sub-agente" e "Nova skill"; a escolha cria o nó ali, já ligado, e `⌘Z` desfaz nó e ligação juntos.
- O menu funciona por teclado (setas, `Enter`, `Esc`, `Tab` cancela); a linha provisória some em 120 ms ao cancelar.
- Da entrada do agente aparece "Novo orquestrador"; de uma skill, "Novo agente".
- O botão "Novo sub-agente" da lista "Delega para" cria o agente à direita, sem sobrepor outro nó, já com a delegação, e seleciona o novo. "Nova skill ligada" faz o mesmo com a skill (fecha a lacuna do B-07).
- Testes: `compositeOps.test.ts` (passo atômico), `canvasActions.test.ts`, `workspaceStore.test.ts`. E2e fica para quando houver Playwright.

Status: feito. Menu ao soltar no vazio conferido no navegador (sub-agente e skill criados já ligados, sub de sub). Falta o julgamento do `zero-to-sys-frontend`.

## B-19 Exportar a delegação por destino

- Claude Code: quem delega e tem `tools` preenchido ganha `Agent` no fim; `tools` vazio continua omitido. O corpo ganha "Subagentes que você aciona".
- Cursor: o corpo ganha a seção mandando acionar pela ferramenta `Task`.
- Codex: o orquestrador recebe a lista achatada dos descendentes; o sub que delega recebe "Quem continua depois de você". Aviso `delegation-adapted`.
- Gemini CLI: o orquestrador vira "Sessão principal" no `GEMINI.md` e não sai em `.gemini/agents/`; o sub com descendentes recebe "Procedimentos incorporados".
- Com cadeia de 4, cada destino marcado mostra no card o aviso com o caminho e a aproximação; o LEIA-ME repete os avisos.
- Ciclo não trava a geração, a mesma entrada gera os mesmos arquivos e, com Codex e Cursor juntos, o `AGENTS.md` sai uma vez só, sem `path-conflict`.
- Testes: `export/delegation.test.ts` (ida e volta por `yaml` e `smol-toml`, determinismo com a ordem dos destinos invertida, marcador neutralizado, ciclo).

Status: feito.

## B-20 Sem app desktop

O Agentis roda só no navegador: sem app desktop, sem scripts nem docs dele.

Status: feito.

## B-21 Contas e sessão

- Cadastro, login, verificação de e-mail, esqueci a senha e redefinir senha por e-mail e senha; Google e GitHub só ativam com as chaves no `.env` (sem elas, botão desativado com dica).
- Rotas `/entrar`, `/cadastro`, `/esqueci-senha`, `/redefinir-senha` e `/verificar-email`; `/app*` sem sessão leva ao login e volta ao destino depois.
- Conta: perfil, trocar senha, contas ligadas, sessões, sair e excluir conta em dois passos.
- Testes: integração da API (isolamento por dono, CSRF, limite de login, exclusão em cascata, logs sem dado pessoal).

Status: feito. Conferido no navegador: cadastro, link do console da API, login, sair e entrar como outro usuário (cada um vê só os seus workflows; recurso alheio dá 404). Falta provar Google e GitHub com chaves reais e um provedor de e-mail real atrás de `Mailer`.

## B-22 Painel de workflows

- `/app` lista os workflows em grade ou lista, com miniatura do grafo (ligações e delegações em cores diferentes), busca, ordenação, estado vazio, esqueleto e erro com "Tentar de novo".
- Criar (em branco ou time de exemplo), abrir no canvas com a transição do card, renomear, duplicar, exportar (.zip e .agent), importar `.agent` (botão ou arrastar) e excluir com confirmação e "Desfazer" de 8 s.
- Atalhos: `N`, `/`, `F2`, `Delete` e setas entre os cards.

Status: feito. Conferido no navegador em 1440 px e 390 px (sem rolagem horizontal). Faltam o chip de problemas por card e a busca por nome de agente ou skill (a API só expõe nome e descrição do workflow).

## B-23 Workflows na nuvem

- O canvas abre e salva pela API com `revision`; o chip da barra mostra Salvando, Salvo na nuvem, Erro, Offline e Conflito.
- Duas abas ou a IA editando: o servidor devolve 409 e a barra oferece "Ver o que mudou", "Recarregar" e "Manter as minhas".
- Os workflows que estavam no `localStorage` são oferecidos para importação uma vez.

Status: feito. Conferido: recarregar mantém tudo; edição local não salva mais mudança da IA mostra "Alterado em outro lugar".

## B-24 Conectar IA (tokens MCP)

- Em Conta, "Conectar IA": criar token com nome, escopo (leitura ou leitura e escrita) e validade, mostrado uma vez (mascarado, com copiar), lista com último uso e cliente, revogar com confirmação.
- Trechos prontos para Claude Code, Cursor, Codex e Claude Desktop, com o token mascarado na tela e inteiro no botão Copiar.
- Token só como hash no banco.

Status: feito. Revogar derruba o MCP na hora (401). O formato de `headers` do Cursor não foi confirmado.

## B-25 Servidor MCP e tempo real

- `POST /api/mcp` com 29 ferramentas (9 de leitura e 20 de escrita), o recurso `agentis://guide` e o prompt `build_agent_team`; `apply_ops` aplica um fluxo inteiro, tudo ou nada.
- Canvas aberto recebe a mudança por SSE (ou consulta a cada 10 s), com animação de entrada, chip "IA editando", toast "A IA aplicou N alterações" com Desfazer.
- Testes: `apps/api/test/mcp.test.ts` (cliente oficial do SDK, Postgres real) e `commands/applyOps.test.ts`.

Status: feito. Conferido com curl e o canvas aberto: `apply_ops` criou sub-agente e skill ligada e o canvas recebeu sem recarregar. Faltam OAuth do MCP (segunda opção), reautenticação para criar token, auditoria em tabela e barramento por `LISTEN/NOTIFY` para várias instâncias da API.

## B-26 Contrato da API no core

Os schemas de resposta do web viraram `@agentis/core/contract` (um único módulo); o web só os reexporta e `apps/api/test/contract.test.ts` valida respostas reais da API (config, criar, ler, salvar, 409 com `current`, cabeçalho, listar com miniatura de delegação, importar e tokens) contra eles.

Status: feito para as respostas. Os schemas de entrada e os tipos de resposta da API ainda vivem em `apps/api/src/contract`; derivá-los dos schemas do core é o próximo passo.

## B-27 Segurança, consistência do editor e testes de hook

- Login: só as falhas contam; o balde e-mail+IP (5 por 15 min) trava quem erra, e o balde só por e-mail (50 por hora) é folgado, então quem erra de outro IP não tranca o dono. Recuperação de senha e reenvio de verificação: e-mail+IP com 429; acima de 10 por hora por e-mail responde o mesmo 200 genérico, sem mandar o e-mail.
- Cota de 100 MB por usuário (criar, importar, duplicar, restaurar e salvar documento maior) com 413 `storage_quota`; 30 escritas grandes por hora; `usage` na listagem e `limits` em `/api/config`.
- `Cache-Control: no-store` em `/api/workflows/*` e `/api/mcp-tokens/*`; logs de erro do cliente do Better Auth saem como `warn`; excluir a conta apaga as linhas de `verifications` pelo id do usuário; `MCP_ALLOWED_HOSTS` inclui o host do site para o MCP funcionar pelo proxy.
- CI (`.github/workflows/ci.yml`: `npm run check` e `npm audit --omit=dev --audit-level=high`) e Dependabot (npm, docker, actions).
- Autosave: pan e zoom não gravam; erro 4xx (exceto 408 e 429) não repete sozinho; edição feita durante uma gravação vai no `pagehide`; guarda de saída do editor (`useBlocker`); mudança remota não sobrescreve edição local feita durante a busca ou a animação; excluir em outra aba para o autosave; 401 limpa o cache do TanStack e fecha o workspace aberto.
- Vista do canvas por workflow e por aparelho no `localStorage`, com ajuste automático quando a vista salva não mostra nenhum nó; `minZoom` 0,1 para o grafo largo caber no celular.
- Tela: cabeçalho do editor no celular, inspetor sólido com abas rolando, painel sem card tracejado abaixo de 640 px, trechos do Conectar IA em várias linhas e com a origem do site, destinos do diálogo de exportar com fade e contador sem dado falso, botões Google e GitHub desativados com dica e `aria-disabled`, menu ao soltar a linha fora do fantasma, zoom semântico (descrição e rodapé somem abaixo de 0,6), `Esc` num nó não volta mais ao painel.
- Testes novos: jsdom e Testing Library no web (projeto `web-dom`): `useEditorSession`, `useLeaveGuard`, `applyRemote`, `useWorkflowActions`, `SocialButtons`, `ConnectionsSection`; `storeBinding`, `autosave`, `initialView`, `dropMenuPlacement`, `queryClient`, `snippets`; API: limites de login e recuperação, cota, `no-store`, exclusão de conta, nível dos logs, hosts do MCP; core: concordância do aviso do Gemini.

Status: feito. Falta o e2e de cadastro, criar, ligar e exportar como suíte (Playwright), e medir 150 nós no navegador (B-15).

## B-28 Validação das CLIs reais

Status: feito. As 12 hipóteses estão em `docs/pesquisa/runtime-cli-2026-12.md`: confirmadas 1, 2, 4, 5, 8 e 10; derrubadas 6 e 9; trocada 12; parciais 3 e 11; não verificada 7. As diferenças entraram em `assets/lib/tools.mjs`, `delegate.mjs`, `supervisor.mjs`, `doctor.mjs` e em `protocolText.ts`.

## B-29 Núcleo do quadro (runtime)

- Registro só-acréscimo `events.jsonl` com lock curto entre processos, linha de base do `git status`, reservas com prazo, guarda e reconciliação. Nenhum conteúdo de arquivo em `.agentis/bus`.
- Aceite: 8 processos × 50 `post` dão 400 linhas válidas com `seq` contínuo; reserva de outra sessão dá código 10; arquivo pré-existente dá 12 e `--reconhecer` libera; lock de pid morto é retomado; estado é reconstruído a partir dos eventos.

Status: feito. `packages/runtime/test/{lock,events,claims,baseline,guard,reconcile,identity,paths}.test.ts`.

## B-30 MCP local stdio (runtime)

- `node .agentis/bin/agentis.mjs mcp` fala JSON-RPC por stdio: `initialize`, `tools/list` (8 ferramentas com o quadro, 2 sem; mais 4 `delegar_*` no modo sessões novas) e `tools/call`, com `structuredContent`.
- Aceite: linha inválida dá -32700, método desconhecido -32601, o servidor continua de pé, o stdout só tem JSON.

Status: feito. `mcp.test.ts`.

## B-31 Delegação por sessão nova (runtime)

- `delegar iniciar | esperar | resultado | cancelar` com supervisor, profundidade, repetição na pilha, teto por árvore, sessões vivas, prazo, cancelamento em árvore, sem injeção.
- Aceite: 6 níveis com profundidade 6 concluem e o 7º é recusado com 4; ciclo A, B, A, B recusa o terceiro A; tarefa com metacaracteres chega byte a byte pelo stdin; prazo e `cancelar` derrubam filho e neto em até 15 s.
- Dentro do sandbox do Codex o supervisor do pai abre o filho (B-28, item 9).

Status: feito, também com Claude e Codex reais (`npm run test:real`).

## B-32 Ganchos, instalar, iniciar e doctor (runtime)

- Ganchos por ferramenta (`guard <ferramenta> <evento>`), `instalar`/`desinstalar` idempotentes e só por acréscimo, `iniciar` com configuração em `run/`, `doctor` e `doctor --reparar`.
- Aceite: `pre-edit` em arquivo reservado por outra sessão sai com 2 e nomeia o dono; `AGENTIS_GUARD=off` não muda nada; `instalar` sem TTY ou dentro de agente sai com 2 sem gravar.

Status: feito. Ganchos do Claude provados com a CLI real (arquivo reservado bloqueado pelo `PreToolUse`). Ganchos do Codex dependem de projeto confiável e de `/hooks`: não foi possível provar sem gravar em `~/.codex`.

## B-33 Despacho central nos quatro destinos e Problemas sem limite

- Todos os agentes saem nos quatro destinos, sem `delegation-depth` nem `delegation-adapted`; todo agente que não é raiz do Claude tem `disallowedTools: Agent`; `agentis-<raiz>/SKILL.md` idêntico nas duas pastas.
- Aceite: cadeia de 6 e ciclo não geram aviso de limite em Problemas.

Status: feito, conferido no navegador (cadeia longa sem aviso de limite).

## B-34 Opções no .agent v3 e runtime no zip

- `workspace.exportOptions` com migração v2 para v3 e fixture; o zip traz `.agentis/bin`, `lib`, `config`, `agentis.json`, `manifesto.json` e `.gitignore` iguais a `runtimeFiles`; sem delegação e sem quadro a saída é a de antes.

Status: feito.

## B-35 Diálogo de exportação

- Painel "Delegação" (despacho central ou sessões novas), interruptor do quadro, profundidade de 2 a 10, tabela de garantia por destino com selos, campos extras do modo sessões novas com transição, opções salvas no workflow e no histórico.

Status: feito, conferido no navegador.

## B-36 Ponta a ponta com CLIs reais e documentação

- `tests/integration/delegacao.e2e.test.ts` (no `npm run check`): zip gerado pelo código num repositório git novo, `doctor`, alteração pré-existente barrada, dois agentes concorrentes, edição por shell acusada, CLI falso em 6 níveis e ciclo.
- `tests/integration/cli-real.e2e.test.ts` (`npm run test:real`): Claude com `haiku` e `--max-budget-usd 0.20`, Codex com `gpt-6-luna` e esforço baixo, e cadeia mista Claude, Codex, Claude.
- Documentação: README, `docs/exportacao.md`, `docs/regras-de-negocio.md` (RN-30 a RN-42), `ARCHITECTURE.md`, `docs/mcp.md`, `docs/formato-agent.md`, `docs/delegacao-e-quadro.md` e `docs/pesquisa/runtime-cli-2026-12.md`.

Status: feito.

## B-37 Ajustes da revisão da delegação e do quadro

- Segurança: estado autoritativo (sessões de delegação, `delegacoes/`, ritmo, contagem por árvore, cópias do Claude e aprovação do runtime) fora do projeto; pedido de sessão filha leva só `{para, tarefa}` e o supervisor do pai revalida e cria tudo; hash de `bin/`, `lib/` e `agentis.json` conferido antes de abrir sessão (`confiar`); sem `--raiz`, `--de` nem `--sessao` alheia com sessão no ambiente; guarda sobre o caminho real (links simbólicos) e sobre todo `.agentis/**` exceto `tarefas/`; resumos de outras sessões como dado não confiável; filho órfão encerrado; segredos redigidos nas mensagens; `post alterou` removido.
- Qualidade: lock com guarda exclusivo para quebrar lock vencido (teste de estresse com 3 quadros em paralelo); sessão do gancho achada pelo CLI aberto direto (Codex, Cursor, Gemini); sub-agentes distintos se bloqueiam; módulos divididos (`launch`, `relay`, `inbox`, `limits`, `integrity`, `tasks`, `hookPaths`, `hookContext`, `cliFlags`); código morto removido; testes do runtime matam a árvore de processos no fim.
- Interface: legenda e notas acessíveis nos selos de garantia, textos sem jargão, tabela de garantia sem rolagem aninhada e em cartões no celular, diálogo como folha no celular, aviso de corte também em Problemas, radiogroup por setas, alvos de toque de 44 px.
- Testes: `packages/runtime/test/security.test.ts` (ataques S1 a S9, lock, sessão do gancho, sub-agentes).

Status: feito.

## B-38 Biblioteca de skills e skills no card do agente

Como usuário, quero um canvas com só agentes e delegações e dar acesso a uma skill arrastando-a até o agente.

- O canvas não desenha skills nem ligações. O card do agente mostra até 2 chips de skill e `+N`; clicar no chip abre a skill no inspetor e o `x` tira o acesso.
- A biblioteca fica à esquerda, com busca e grupos Compartilhadas (3 agentes ou mais), Específicas (1 ou 2) e Sem uso. Cada item mostra a contagem de agentes, as cores deles e as pendências.
- A biblioteca recolhe num trilho de 52 px e abre de novo; a escolha fica no `localStorage`. Abaixo de 1100 px começa recolhida.
- Arrastar uma skill até um agente dá o acesso: os agentes sem a skill ganham anel tracejado, o alvo cresce com "Soltar para dar acesso" (ou "Já tem acesso" em âmbar) e o chip entra com pulso no nó. A aba Skills do inspetor também aceita soltar.
- Passar o mouse numa skill acende os agentes que a usam e esmaece os outros.
- Com um agente selecionado, o `+` do item dá acesso e o check tira.
- Clicar no item abre a skill no inspetor da direita (Geral, Instruções, Arquivos, Agentes).

Status: feito.

## B-39 Projetos no banco e no core

Como usuário, quero separar meus workflows em projetos. Spec: `docs/planejamento/projetos/especificacao.md`. Regras: RN-43 a RN-47.

- Tabela `projects` (dono, nome, cor, ordem, exclusão branda) e `workflows.project_id` com `on delete set null`; workflows existentes ficam em "Sem projeto".
- `LIMITS.projects` (trava contra abuso) e funções puras de nome, cor e ordem em `packages/core/src/projects`.
- Seed cria o projeto "Exemplos" com o time de exemplo.

Status: feito.

## B-40 API de projetos

- `GET/POST /api/projects`, `PATCH/DELETE /api/projects/:id`, `POST /api/projects/:id/restore`, `POST /api/workflows/move`, filtro `project` na lista e `projectId` em criar, importar e `PATCH` do workflow.
- Mover não muda `revision` nem `updatedAt`. Duplicar mantém o projeto.
- Testes de API, negação e contrato.

Status: feito.

## B-41 Painel com projetos

- Barra lateral de projetos (seletor no celular), filtro `?projeto=` na URL, seções recolhíveis na vista "Todos", criar, renomear, mudar cor, reordenar e excluir com "Desfazer".
- Mover workflow pelo menu do card, arrastando, pelo teclado (`M`) e em lote.
- Novo workflow e importar dentro do projeto aberto.

Status: feito. Roteiro no navegador conferido em 1440 px e 390 px.

## B-42 Projeto no canvas

- Caminho "Projeto / Workflow" na barra do editor; clicar no projeto volta ao painel filtrado, com a guarda de saída.

Status: feito. Roteiro no navegador conferido em 1440 px e 390 px.

## B-43 Projetos no MCP

- `list_projects`, `create_project`, `update_project`, `move_workflow`; `projectId` em `list_workflows`, `create_workflow`, `duplicate_workflow` e `import_agent_file`.

Status: feito.

## Decisões em aberto

- Exemplo pronto (`exampleWorkspace.ts` e "Carregar exemplo"): fica por enquanto, mas foge do "sem catálogo pronto no MVP". Decidir com o usuário se sai.
- E2e com Playwright (cadastro, login, criar workflow, ligar, exportar, MCP ao vivo): o roteiro foi percorrido à mão com Playwright em 2026-11-30, mas não virou suíte no repositório (pede `@playwright/test`, navegador e API com banco no CI).
- Modelo em destinos que não são o Claude: o valor segue como está (RN-12) e o aviso nomeia os destinos; omitir alias do Claude ou escolher por destino fica para depois.

## Depois do MVP

Modelo por destino, tema claro, React Flow 13, busca de nós, pré-visualização do diff antes de exportar.
