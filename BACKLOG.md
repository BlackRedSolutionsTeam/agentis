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

- Dado uma conta sem workflows, quando entro no painel, então vejo o estado vazio com "Novo workflow" e "Time de exemplo".
- Quando crio "Meu time", então o editor abre e, depois de recarregar a página, o card "Meu time" aparece no painel com data de atualização.
- O documento salvo passa em `parseAgentFile` (a API valida com o mesmo schema do core).
- Testes: `slugify`, schema e `parseAgentFile` sem perda, e a API com Postgres real (criar, ler, salvar com `revision`).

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

Como usuário, quero saber o que falta preencher no time.

- O botão "Problemas (N)" na barra superior abre a lista de erros e avisos (RN-03 a RN-15).
- O clique num item seleciona o nó, centraliza a tela nele com animação e foca o campo.
- O nó com erro mostra um selo vermelho; com aviso, um selo âmbar.
- Testes de `validateWorkspace` cobrindo cada código.

Status: feito.

## B-11 Salvar e importar `.agent` (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

## B-12 Exportar `.zip` para o Claude Code (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

## B-13 Destinos Codex + AGENTS.md, Cursor e Gemini CLI (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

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

Status: parcial. Tokens, transições de todas as camadas, preferência de energia e movimento reduzido prontos. A energia cai para "baixa" com zoom abaixo de 0,5 e desliga abaixo de 0,35; o orçamento de 120 cometas é dividido entre as arestas visíveis (zero acima de 120). "Desligada" no app também para as animações CSS (`html[data-motion]`). Os nós só re-renderizam quando mudam de fato (`buildNodes` reaproveita, `stableIssues` mantém o mapa). Sem `backdrop-filter` nem `drop-shadow`; o varrido da seleção gira por `transform`. O bundle principal ficou em 863 kB (editor e Markdown em chunks lazy; o chunk do editor é pré-carregado ao passar o mouse no card e quando o painel fica ocioso). Medido em 2026-11-30 (Chromium headless, renderização por software, 1440x900, 50 agentes, 100 skills, 300 ligações e 49 delegações): arrastar nó 34 fps, zoom 42 fps e pan com a roda 16 fps (p95 de 233 ms), contra 61, 58 e 47 fps no exemplo de 7 nós. O pan com 150 nós não está fluido; falta achar o custo (re-render por movimento com `onlyRenderVisibleElements` ou as 349 arestas animadas) e repetir a medição numa GPU real.

## B-16 Build local

Removido em 2026-11-30 junto com o app desktop: o Agentis roda só no navegador, e `npm run build` gera o site em `dist/`.

## B-17 Delegação entre agentes no canvas

Como usuário, quero ligar um agente orquestrador aos sub-agentes dele e ver quem aciona quem.

- O nó do agente tem handle de entrada à esquerda e de saída à direita. Arrastar da saída de A para B cria a delegação: energia em chevrons, seta no destino e cor de A para a de B. O selo de A vira "Orquestrador" e o de B "Sub-agente", com transição.
- A para A e skill para skill deixam o conector vermelho e não criam nada. Repetir A para B mostra o toast "Já delega".
- Criar B para A com A para B existindo cria a aresta, as duas ficam âmbar e "Problemas" mostra o ciclo (RN-23). O aviso `delegation-cut` aparece quando a cadeia passa de `exportOptions.maxDepth`.
- Selecionar a aresta e apertar `Delete` remove a delegação com fade; desfazer restaura.
- Excluir um agente com delegações pede confirmação com "Delega para" e "Acionado por"; confirmar remove as delegações e desfazer restaura tudo.
- O inspetor tem a aba "Equipe" com contador, as listas "Delega para" e "Acionado por" (caixas que criam e removem delegações, com aviso de ciclo na opção) e o selo do papel no cabeçalho.
- Um documento v1 é migrado na leitura para v2 com `delegations: []`. Um v2 com delegação órfã, repetida ou para o próprio agente é recusado com a mensagem certa.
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

## B-19 Exportar a delegação por destino (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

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
- Criar (em branco ou time de exemplo), abrir no canvas com a transição do card, renomear, duplicar e excluir com confirmação e "Desfazer" de 8 s.
- Atalhos: `N`, `/`, `F2`, `Delete` e setas entre os cards.

Status: feito. Conferido no navegador em 1440 px e 390 px (sem rolagem horizontal). Faltam o chip de problemas por card e a busca por nome de agente ou skill (a API só expõe nome e descrição do workflow).

## B-23 Workflows na nuvem

- O canvas abre e salva pela API com `revision`; o chip da barra mostra Salvando, Salvo na nuvem, Erro, Offline e Conflito.
- Duas abas ou a IA editando: o servidor devolve 409 e a barra oferece "Ver o que mudou", "Recarregar" e "Manter as minhas".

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

Os schemas de resposta do web viraram `@agentis/core/contract` (um único módulo); o web só os reexporta e `apps/api/test/contract.test.ts` valida respostas reais da API (config, criar, ler, salvar, 409 com `current`, cabeçalho, listar com miniatura de delegação e tokens) contra eles.

Status: feito para as respostas. Os schemas de entrada e os tipos de resposta da API ainda vivem em `apps/api/src/contract`; derivá-los dos schemas do core é o próximo passo.

## B-27 Segurança, consistência do editor e testes de hook

- Login: só as falhas contam; o balde e-mail+IP (5 por 15 min) trava quem erra, e o balde só por e-mail (50 por hora) é folgado, então quem erra de outro IP não tranca o dono. Recuperação de senha e reenvio de verificação: e-mail+IP com 429; acima de 10 por hora por e-mail responde o mesmo 200 genérico, sem mandar o e-mail.
- Cota de 100 MB por usuário (criar, duplicar, restaurar e salvar documento maior) com 413 `storage_quota`; 30 escritas grandes por hora; `usage` na listagem e `limits` em `/api/config`.
- `Cache-Control: no-store` em `/api/workflows/*` e `/api/mcp-tokens/*`; logs de erro do cliente do Better Auth saem como `warn`; excluir a conta apaga as linhas de `verifications` pelo id do usuário; `MCP_ALLOWED_HOSTS` inclui o host do site para o MCP funcionar pelo proxy.
- CI (`.github/workflows/ci.yml`: `npm run check` e `npm audit --omit=dev --audit-level=high`) e Dependabot (npm, docker, actions).
- Autosave: pan e zoom não gravam; erro 4xx (exceto 408 e 429) não repete sozinho; edição feita durante uma gravação vai no `pagehide`; guarda de saída do editor (`useBlocker`); mudança remota não sobrescreve edição local feita durante a busca ou a animação; excluir em outra aba para o autosave; 401 limpa o cache do TanStack e fecha o workspace aberto.
- Vista do canvas por workflow e por aparelho no `localStorage`, com ajuste automático quando a vista salva não mostra nenhum nó; `minZoom` 0,1 para o grafo largo caber no celular.
- Tela: cabeçalho do editor no celular, inspetor sólido com abas rolando, painel sem card tracejado abaixo de 640 px, trechos do Conectar IA em várias linhas e com a origem do site, botões Google e GitHub desativados com dica e `aria-disabled`, menu ao soltar a linha fora do fantasma, zoom semântico (descrição e rodapé somem abaixo de 0,6), `Esc` num nó não volta mais ao painel.
- Testes novos: jsdom e Testing Library no web (projeto `web-dom`): `useEditorSession`, `useLeaveGuard`, `applyRemote`, `useWorkflowActions`, `SocialButtons`, `ConnectionsSection`; `storeBinding`, `autosave`, `initialView`, `dropMenuPlacement`, `queryClient`, `snippets`; API: limites de login e recuperação, cota, `no-store`, exclusão de conta, nível dos logs, hosts do MCP; core: concordância do aviso do Gemini.

Status: feito. Falta o e2e de cadastro, criar e ligar como suíte (Playwright), e medir 150 nós no navegador (B-15).

## B-28 Validação das CLIs reais (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

## B-29 Núcleo do quadro (runtime) (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

## B-30 MCP local stdio (runtime) (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

## B-31 Delegação por sessão nova (runtime) (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

## B-32 Ganchos, instalar, iniciar e doctor (runtime) (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

## B-33 Despacho central nos quatro destinos e Problemas sem limite (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

## B-34 Opções no .agent v3 e runtime no zip (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

## B-35 Diálogo de exportação (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

## B-36 Ponta a ponta com CLIs reais e documentação (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

## B-37 Ajustes da revisão da delegação e do quadro (removido)

Status: removido em 2026-12-02. Exportação, runtime e arquivo `.agent` saíram do produto; as skills do MCP (B-44) ocupam o lugar (B-45).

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

- `GET/POST /api/projects`, `PATCH/DELETE /api/projects/:id`, `POST /api/projects/:id/restore`, `POST /api/workflows/move`, filtro `project` na lista e `projectId` em criar e `PATCH` do workflow.
- Mover não muda `revision` nem `updatedAt`. Duplicar mantém o projeto.
- Testes de API, negação e contrato.

Status: feito.

## B-41 Painel com projetos

- Barra lateral de projetos (seletor no celular), filtro `?projeto=` na URL, seções recolhíveis na vista "Todos", criar, renomear, mudar cor, reordenar e excluir com "Desfazer".
- Mover workflow pelo menu do card, arrastando, pelo teclado (`M`) e em lote.
- Novo workflow dentro do projeto aberto.

Status: feito. Roteiro no navegador conferido em 1440 px e 390 px.

## B-42 Projeto no canvas

- Caminho "Projeto / Workflow" na barra do editor; clicar no projeto volta ao painel filtrado, com a guarda de saída.

Status: feito. Roteiro no navegador conferido em 1440 px e 390 px.

## B-43 Projetos no MCP

- `list_projects`, `create_project`, `update_project`, `move_workflow`; `projectId` em `list_workflows`, `create_workflow` e `duplicate_workflow`.

Status: feito.

## Decisões em aberto

- Exemplo pronto (`exampleWorkspace.ts` e "Carregar exemplo"): fica por enquanto, mas foge do "sem catálogo pronto no MVP". Decidir com o usuário se sai.
- E2e com Playwright (cadastro, login, criar workflow, ligar, MCP ao vivo): o roteiro foi percorrido à mão com Playwright em 2026-11-30, mas não virou suíte no repositório (pede `@playwright/test`, navegador e API com banco no CI).
- `exportOptions` ficou no documento só por compatibilidade (só `maxDepth` tem uso, no aviso `delegation-cut`). Decidir se um dia sai, com migração.

## Depois do MVP

Tema claro, React Flow 13, busca de nós, aviso no app de que a lista de skills do MCP mudou (hoje o servidor não guarda sessão).

## B-44 Workflows como skills do MCP

Como usuário do Claude Code, quero chamar um workflow como `/agentis:<nome>` sem exportar nada.

- Dado um token e o servidor conectado, quando abro o menu `/`, então cada workflow com pelo menos um agente aparece como skill; workflow sem agente não aparece.
- Com o cabeçalho `X-Agentis-Project` o nome é o do workflow e só os workflows daquele projeto entram; sem o cabeçalho, workflow em projeto é `<projeto>-<workflow>` e sem projeto é `<workflow>`. Nome repetido ganha `-2`, `-3`.
- Projeto inexistente ou de outra conta responde 404; só os workflows do dono do token aparecem, nos escopos `read` e `write`.
- A skill traz `SKILL.md` (time, agentes, por onde começar, mapa de delegação), `agents/<slug>.md`, `skills/<slug>.md` e os arquivos de apoio.
- Respeita os limites do Claude Code: 100 skills por servidor, 100 KB por arquivo e 400 KB por skill; o que passar fica fora da lista, com aviso no log.
- Testes: `packages/core/src/team-skill/teamSkill.test.ts` e `apps/api/test/mcpSkills.test.ts`.

Status: feito. RN-48, `docs/mcp.md`.

## B-45 Remoção da exportação, do runtime e do `.agent`

Como dono do produto, quero um caminho só para levar o time à IA: o MCP.

- Saem o `.zip` para Claude Code, Codex, Cursor e Gemini CLI, o runtime local (`packages/runtime`, quadro, delegação por sessão, MCP stdio), o teste ponta a ponta com CLIs, o `.agent` como arquivo do usuário (baixar, importar, arrastar), as ferramentas `export_agent_file`, `import_agent_file` e `preview_export`, a rota `POST /api/workflows/import` e o banner de importação do `localStorage` antigo.
- O schema do documento e a migração de versões ficam (`packages/core/src/agent-file`), porque o banco valida e migra os documentos com eles. `exportOptions`, `lastEditSource: 'import'` e `documentVersion` ficam por compatibilidade.
- `npm run check` é o único portão (CI inclusive).

Status: feito. RN-17, RN-20, RN-25 e RN-30 a RN-42 e RN-47 marcadas como removidas.

## B-46 Banco e API da comunidade

Como dono, quero compartilhar um workflow e como usuário quero importar uma cópia que acompanhe o original. Spec: `docs/planejamento/comunidade/especificacao.md`. Regras: RN-49 a RN-53.

- Tabelas `community_listings` e `community_stars`, colunas `source_listing_id` e `source_revision` em `workflows` e `lastEditSource` `community` (migração `0002_community.sql`).
- Rotas `GET/PUT /api/workflows/:id/community`, `POST /api/workflows/:id/detach`, `GET /api/community`, `GET /api/community/:listingId`, `PUT/DELETE /api/community/:listingId/star` e `POST /api/community/:listingId/import` (30 por hora).
- Sincronização por puxada em listar, abrir, `/head`, duplicar e leitura pelo MCP; trava `workflow_linked` em salvar, editar e renomear. `community` no `WorkflowSummary`, no `list_workflows` e no `get_workflow`.
- Contrato em `@agentis/core/contract` e `listingPreview` e `canShare` em `packages/core/src/community`.
- Testes: `apps/api/test/community.test.ts` (ligar, desligar e religar, negação por dono, importar, estrela, sincronização, congelamento, trava, desvincular e conta excluída) e `apps/api/test/contract.test.ts`.

Status: feito.

## B-47 Página Comunidade e página da listagem

- Item "Comunidade" no menu, rotas `/app/comunidade` e `/app/comunidade/:listingId`, busca, ordem, cartões, estrela otimista, importar com escolha de projeto e estado "indisponível". Spec, seção 5.

Status: feito. `apps/web/src/features/community` (`CommunityPage.test.tsx`, `communityParams.test.ts`). Conferido no navegador em 2026-12-02: compartilhar, link, estrela, importar para projeto e abrir a cópia.

## B-48 Compartilhar e cópia só leitura no editor

- Diálogo "Compartilhar na comunidade…" (card e barra do editor), selos no card e faixa no editor com "Desvincular para editar"; canvas, inspetores e atalhos de edição só leitura na cópia vinculada. Spec, seção 5.

Status: feito. `ShareDialog.test.tsx` e `editor/readOnlyCopy.test.tsx`. Conferido no navegador: faixa da cópia e canvas sem arrastar. O editor descobre a cópia pela lista de workflows, porque `GET /api/workflows/:id` ainda não traz `community`.

## B-49 Documentação da comunidade

- `docs/api.md` (rotas, `community` no `WorkflowSummary`, erros, sincronização e trava), `docs/mcp.md`, RN-49 a RN-53, README e ARCHITECTURE.

Status: feito.
