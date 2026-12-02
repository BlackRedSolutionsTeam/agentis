# Regras de negócio

Cada regra aponta onde ela vive no código. Mudou a regra: mude o código, o teste e este arquivo no mesmo PR.

## RN-01 Nome de exibição

Agente, skill e workspace: obrigatório, sem espaços nas pontas, de 1 a 80 caracteres. Pode repetir.
Código: `normalizeName` em `packages/core/src/fieldRules.ts`.

## RN-02 Slug

- Agente e skill. Formato `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`, de 1 a 64 caracteres: começa com letra, sem hífen duplo nem hífen nas pontas.
- Na criação, vem de `slugify(nome)`: remove acentos (NFD), passa para minúsculas, troca o que não é `[a-z0-9]` por `-`, junta hífens repetidos, descarta o que vem antes da primeira letra e corta em 64.
- Se ficar vazio, vira `agente` ou `skill`. Conflito recebe sufixo `-2`, `-3`...
- É único por tipo dentro do workspace. Um agente e uma skill podem ter o mesmo slug.
- Renomear não muda o slug, com uma exceção: enquanto o slug ainda é o do nome padrão (`novo-agente`, `nova-skill`, com ou sem sufixo numérico), o inspetor o regenera do nome novo uma vez, ao sair do campo Nome (`slugAfterRename`). O botão "Gerar do nome" refaz o slug quando o usuário quiser.
- O slug é o nome do arquivo do agente e da skill dentro da skill do MCP (`agents/<slug>.md`, `skills/<slug>.md`, RN-48).

Código: `packages/core/src/slug.ts`, `applySlug` em `packages/core/src/ops/patchSteps.ts`.

## RN-03 Descrição

De 0 a 1024 caracteres, uma linha (quebras coladas viram espaço). É obrigatória: sem ela o agente fica com erro em Problemas.
Código: `normalizeDescription`; a obrigatoriedade está em `validateWorkspace`.

## RN-04 Instruções (Markdown)

Até 100.000 caracteres e obrigatórias: sem elas o item fica com erro em Problemas. Skill acima de 500 linhas gera um aviso (recomendação da especificação Agent Skills).
Código: `validateInstructions`, `validateWorkspace` (`skill-too-long`).

## RN-05 Rascunho

Tudo é salvo mesmo incompleto. A validação gera itens do tipo erro ou aviso. Erros e avisos aparecem em Problemas e nunca impedem o salvamento.
Código: `validateWorkspace`, `hasBlockingIssues`.

| Código                  | Severidade | Regra                             |
| ----------------------- | ---------- | --------------------------------- |
| `description-missing`   | erro       | RN-03                             |
| `instructions-missing`  | erro       | RN-04                             |
| `slug-duplicated`       | erro       | RN-02                             |
| `limit-exceeded`        | erro       | RN-15                             |
| `delegation-cycle`      | aviso      | RN-23                             |
| `workspace-empty`       | erro       | sem agentes não há time para usar |
| `skill-too-long`        | aviso      | RN-04                             |
| `skill-orphan`          | aviso      | RN-09                             |
| `agent-too-many-skills` | aviso      | RN-10                             |

## RN-06 Ligação e delegação

- Há dois tipos de relação: ligação (agente → skill) e delegação (agente → agente, dirigida, RN-21). Só a delegação é aresta no canvas; a ligação aparece como chip de skill no card do agente.
- A ligação nasce ao arrastar a skill da biblioteca até o card do agente ou até a aba Skills do inspetor, pelo `+` da biblioteca com o agente selecionado ou pela aba Skills. Arrastar para um agente que já tem a skill não cria nada e mostra o toast "«agente» já tem acesso a «skill»".
- Na delegação, o sentido vem dos handles: saída (direita) → entrada (esquerda). Arrastar a partir da entrada inverte o sentido.
- Ligação duplicada é ignorada, com o toast "Já ligados"; delegação duplicada, com "Já delega".
- Nenhuma das duas tem atributos.

Código: `connect` em `packages/core/src/ops/links.ts`, `delegate` em `packages/core/src/ops/delegations.ts`, `resolveConnection` em `apps/web/src/features/canvas/connectionRules.ts`, `giveSkillAccess` em `apps/web/src/features/canvas/canvasActions.ts`.

## RN-07 Excluir skill

- Sem ligações: exclui na hora, com toast "Desfazer" por 6 s.
- Com ligações: confirmação mostrando "Ligada a N agentes: A, B...".
- Remove a skill e as ligações dela. Desfazer restaura as duas.

Código: `removeSkill`, `describeSkillRemoval`; desfazer pelo histórico do `workspaceStore`.

## RN-08 Excluir agente

Mesma regra da RN-07. As ligações e as delegações nos dois sentidos saem; as skills e os outros agentes ficam. A confirmação lista "Ligado a N skills: …", "Delega para N agentes: …" e "Acionado por N agentes: …". Desfazer restaura tudo.
Código: `removeAgent`, `describeAgentRemoval`.

## RN-09 Skill sem agente

Permitida. Gera o aviso "sem agente" e um selo no nó. Na skill do MCP (RN-48), ela só chega aos agentes ligados a ela.

## RN-10 Muitas skills em um agente

Mais de 32 skills num agente: aviso, porque o Claude Code pré-carrega só as 32 primeiras.

## RN-11 Cor e ícone

Cor: uma das 8 cores do Claude Code (`red blue green yellow purple orange pink cyan`), com rodízio na criação. Ícone: lista fechada de 24 ícones lucide; valor desconhecido no documento vira `bot`.
Código: `AGENT_COLORS`, `AGENT_ICONS` em `packages/core/src/types.ts`; `.catch('bot')` no schema.

## RN-12 Modelo

Texto livre opcional de até 100 caracteres. Vazio significa herdar. Nomes de modelo são próprios de cada ferramenta; na skill do MCP o valor aparece no arquivo do agente como está, e vazio é omitido.

## RN-13 Ferramentas permitidas

Até 50 itens, cada um com 1 a 100 caracteres, sem vírgula; repetidas são ignoradas. Vazio significa herdar todas. Os nomes de ferramenta mudam de produto para produto, então o Agentis só os guarda e os mostra no arquivo do agente da skill do MCP. A lista decide se o agente "edita arquivos" (sem lista, ou com `Edit`, `Write`, `MultiEdit`, `NotebookEdit` ou `Bash`), o que o mapa de delegação da skill usa para pedir que agentes que editam rodem em série.
Código: `normalizeTools`, `editsFiles` em `packages/core/src/team-skill/plan.ts`.

## RN-14 Arquivos de apoio da skill

- Até 20 por skill.
- Caminho relativo POSIX que casa com `^(?:[A-Za-z0-9_][A-Za-z0-9._-]{0,63}/){0,2}[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$`: até 3 níveis, sem `..`, sem arquivo oculto, sem `/` no início.
- Não pode ser `SKILL.md` (sem diferenciar maiúsculas) e é único na skill, também sem diferenciar maiúsculas.
- Conteúdo em texto de até 200.000 caracteres.

Código: `packages/core/src/ops/skillFiles.ts`, `validateFilePath`, `validateFileContent`.

## RN-15 Limites por workspace

O Agentis é gratuito e não tem limite de produto. Os tetos abaixo são travas contra abuso, para um usuário não sobrecarregar o servidor nem o canvas; ninguém de uso normal chega perto.

200 agentes, 500 skills, 2.000 ligações, 1.000 delegações e documento de até 20 MB por workflow. Na conta: 200 workflows ativos (RN-27), 1.000 projetos ativos (RN-43) e 100 MB somando os documentos. Acima disso, a criação é bloqueada com mensagem.
Código: `LIMITS` em `packages/core/src/limits.ts`.

## RN-16 Excluir workflow

- Pede confirmação com o nome e a contagem de agentes e skills. Depois de excluir, o toast "Desfazer" fica 8 s (`UNDO_WINDOW_MS`).
- A exclusão é branda no servidor: o workflow some das listas e pode ser restaurado em até 1 hora (`POST /api/workflows/:id/restore`). Depois disso, sai de vez.
- Pelo MCP, `delete_workflow` exige `confirmName` com o nome exato e não tem restauração pela ferramenta.

Código: `remove` em `apps/web/src/features/dashboard`, `workflows/service.ts` na API.

## RN-17 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-18 Autosave

- Toda mudança do documento é gravada na API (`PUT /api/workflows/:id` com `revision`) 800 ms depois da última edição, com espera máxima de 5 s.
- Uma gravação por vez; a pendente é sempre a mais recente.
- Salva tudo ao voltar ao painel e, em `pagehide`, com `fetch keepalive` (a edição feita durante uma gravação em andamento também vai).
- Sair do editor com gravação pendente tenta gravar antes; se falhar ou houver conflito, pergunta: continuar editando ou sair e descartar.
- Erro 4xx (exceto 408 e 429) não é repetido sozinho: o indicador mostra Erro e a gravação só sai de novo numa nova edição ou em "Tentar de novo". Erro de rede e 5xx repetem com intervalo crescente.
- Mudança vinda de outro lugar só é aplicada se nada foi editado localmente desde o início da busca; senão vira a barra "Alterado em outro lugar".
- Workflow excluído em outra aba para o autosave e mostra "não encontrado".
- Seleção, zoom durante o gesto e painéis abertos não são documento. O viewport não é gravado no servidor: fica no `localStorage`, por workflow e por aparelho, só ao terminar um gesto da pessoa. Sem vista salva, ou com uma vista em que nenhum nó aparece (ou com zoom abaixo de 0,3 num grafo que cabe na tela), o canvas ajusta o grafo à tela. Pan e zoom nunca disparam gravação.
- O indicador da barra mostra Salvando, Salvo na nuvem, Erro, Offline e Conflito.

Código: `apps/web/src/features/workspace/autosave.ts`, `useAutosave.ts`, `workflowSync.ts`.

### Máquina de estados do salvamento

`idle` → (edição) `pending` → (debounce) `saving` → `saved` | `error` | `conflict`.

- `error` volta a `saving` por nova tentativa (1 s, 2 s, 5 s, 10 s e repete 10 s) ou por "Tentar agora" (`flush`).
- `conflict` (409 `revision_conflict`: o servidor tem uma revisão mais nova) não tenta de novo. A barra oferece "Ver o que mudou", "Recarregar" (descarta as edições locais) e "Manter as minhas" (grava por cima, com a revisão atual).
- Uma edição em `saving` vai para `pending` assim que a gravação atual termina.
- Falha mantém o documento em memória; o pendente é regravado.

## RN-19 Desfazer e refazer

- 100 passos por workspace aberto, só na sessão.
- Arrastar nós conta como um passo (o canvas chama `moveNodes` ao soltar).
- Digitação no mesmo campo se agrupa por 1 s.
- O viewport não entra no histórico: desfazer não move a câmera.

Código: `src/features/workspace/history.ts`, `workspaceStore.ts`.

## RN-20 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-21 Delegação

- Liga um agente de origem a um agente de destino: "A delega para B".
- Recusas:
  - A para A: código `delegation-self`, conector vermelho, "Um agente não pode delegar para ele mesmo.".
  - Repetida no mesmo sentido: código `delegation-duplicated`, toast "Já delega".
- O sentido contrário (B → A com A → B existindo) é permitido e forma um ciclo (RN-23).
- Delegação para agente inexistente dá `not-found`. Limite: `LIMITS.delegations` (RN-15).
- Etapa (`step`, opcional, 1 a 20) ordena os sub-agentes do mesmo agente: a etapa 1 roda primeiro, os da mesma etapa podem rodar juntos e a seguinte espera a anterior; sem etapa, quando precisar. Fora do intervalo: `delegation-step-invalid`. Editável no painel do agente ("Ordem dos sub-agentes", a partir de 2 sub-agentes), no MCP (`step` em `add_delegation` e na op `delegate`) e visível como número na seta. `analyzeDelegations` lista os delegados por etapa, o `organize_layout` empilha os irmãos nessa ordem e a skill do MCP escreve a etapa no mapa de delegação e nas listas de delegados, com a regra das etapas.
- Excluir a aresta tem fade, e desfazer restaura.

Código: `delegate`, `undelegate`, `undelegatePair` e `setDelegationStep` em `packages/core/src/ops/delegations.ts`.

## RN-22 Papel derivado

- Calculado a cada mudança a partir das delegações, nunca gravado (o documento do workflow não tem campo de papel).
  - **Sub-agente:** alguém delega para ele (pode também delegar).
  - **Orquestrador:** delega e ninguém delega para ele.
  - **Agente:** não tem delegação em nenhum sentido.
- Num ciclo que ninguém de fora aciona, todos os membros são sub-agentes.
- Aparece como selo animado no nó e no cabeçalho do inspetor.

Código: `agentRole` e `analyzeDelegations` em `packages/core/src/delegation.ts`.

## RN-23 Cadeia e ciclo

- **Cadeia** = número de agentes no caminho mais longo a partir de um orquestrador (ou de um ciclo que ninguém de fora aciona). Um grupo em ciclo conta como o número de agentes que tem (pior caso sem repetir agente).
- Algoritmo linear: componentes fortemente conexos (Tarjan iterativo) viram um grafo sem ciclos, onde se calculam altura e nível. Empates pela ordem de `ws.agents`, então o resultado é determinístico.
- Aviso `delegation-cycle` (informativo): um por grupo em ciclo, com alvo no primeiro membro. "Ciclo: A → B → C → A. Tudo bem: cada agente pode atuar até 2 vezes na cadeia. Diga nas instruções quando parar."
- A cadeia calculada alimenta o aviso `delegation-cut` da aba Problemas, quando passa de `exportOptions.maxDepth` (opção do documento, 2 a 10, padrão 5). Nada limita a cadeia de verdade.

Nada é bloqueado; ciclo vira aviso informativo em "Problemas".

## RN-24 Criar já ligado

- Soltar a linha de conexão no vazio abre um menu no ponto onde soltou:
  - da saída de um agente: "Novo sub-agente" e "Nova skill";
  - da entrada de um agente: "Novo orquestrador" (agente novo que delega para este);
  - de uma skill: "Novo agente" (agente novo ligado a ela).
- O nó nasce ali, já ligado, em um único passo de desfazer, fica selecionado e o foco vai para o campo Nome. `Esc` ou clicar fora cancela.
- Os botões "Novo sub-agente" (aba Equipe) e "Nova skill ligada" (aba Skills) do inspetor fazem o mesmo, à direita do agente e sem sobrepor outro nó.

Código: `addSubAgent`, `addDelegator`, `addLinkedSkill` e `addLinkedAgent` em `packages/core/src/compositeOps.ts`; `createConnected` na feature canvas.

## RN-25 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-26 Conta e sessão

- Cadastro e login por e-mail e senha, Google e GitHub (Better Auth). Google e GitHub só aparecem ativos quando o par `*_CLIENT_ID` e `*_CLIENT_SECRET` está no `.env`; sem o par, o botão fica desativado com dica (em produção some).
- Senha de 12 a 128 caracteres (o web lê o limite de `GET /api/config`). Verificação de e-mail vale 1 h e a recuperação de senha 30 min; o e-mail precisa estar verificado para entrar (`REQUIRE_EMAIL_VERIFICATION`, padrão `true`).
- Em desenvolvimento o e-mail sai no console da API (`MAIL_DRIVER=console`), atrás da interface `Mailer`. Em produção o boot falha com o mailer `console` ou com segredo que começa com `dev-only`.
- Limite de tentativas de login por IP e por e-mail (429 com `Retry-After`). Excluir a conta é em dois passos (senha, depois o link de confirmação) e apaga workflows, tokens e sessões.
- Cada usuário só vê os próprios workflows e projetos. Recurso de outro dono responde 404.

Código: `apps/api/src/auth`, `apps/web/src/features/auth` e `features/account`.

## RN-27 Workflow no servidor

- O workflow é um documento JSONB (validado pelo schema do core, `packages/core/src/agent-file`, com migração de versões antigas na leitura) mais colunas de resumo: nome, contagens, `revision`, datas, origem da última edição e miniatura.
- Toda escrita leva a `revision` que o cliente conhece. Se a do servidor for outra, a resposta é 409 `revision_conflict` com a revisão atual e nada é gravado.
- Travas contra abuso (RN-15): 200 workflows ativos por usuário, documento de até 20 MB e corpo JSON comum de até 64 KB.
- A miniatura do painel é calculada no servidor (até 80 nós e 160 arestas) e mostra ligações e delegações com cores diferentes.

Código: `apps/api/src/workflows`, `docs/api.md`.

## RN-28 Token pessoal e MCP

- O usuário cria tokens em Conta, "Conectar IA", com nome, validade (7, 30, 90 ou 365 dias) e escopo (só leitura ou leitura e escrita). O token aparece uma única vez; no banco fica só o hash. O painel lista prefixo, último uso e cliente, e permite revogar. Limite de 20 tokens ativos.
- O servidor MCP (`POST /api/mcp`, Streamable HTTP) age em nome do dono do token. Token só leitura expõe apenas as ferramentas de leitura. O token não vale nas rotas REST.
- Toda escrita pelo MCP usa as mesmas funções puras de `packages/core` que o canvas e respeita a `revision` (`expectedRevision`). `apply_ops` é tudo ou nada, com até 200 operações.
- Conta, senha, tokens e exclusão de conta não existem como ferramentas.

Código: `apps/api/src/mcp`, `apps/api/src/mcp-tokens`, `packages/core/src/commands`, `docs/mcp.md`.

## RN-29 Edição em tempo real

- Toda gravação publica o evento `updated` (`revision`, `source` `web` ou `mcp`, `clientId`, `clientName`) em `GET /api/workflows/:id/events` (SSE, heartbeat de 25 s, 5 conexões por usuário). Sem SSE, o web consulta `/head` a cada 10 s.
- Com o canvas aberto: se não há edição local pendente, a mudança é aplicada com animação (nós e arestas novos entram, removidos saem) e vira um passo do histórico; a câmera não se move. Com edição pendente, aparece o aviso "Alterado em outro lugar" com Recarregar e Manter as minhas.
- Mudança da própria aba (`clientId` igual) é ignorada.

Código: `apps/web/src/features/editor/remoteWatcher.ts`, `remoteSync.ts`, `applyRemote.ts`.

## RN-30 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-31 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-32 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-33 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-34 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-35 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-36 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-37 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-38 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-39 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-40 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-41 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-42 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-43 Projeto

- Agrupa workflows do mesmo dono. Um workflow fica em no máximo um projeto; sem projeto, aparece em "Sem projeto".
- Nome de 1 a 80 caracteres, único entre os projetos ativos do usuário sem diferenciar maiúsculas nem acentos. Nome repetido responde 409 `project_name_taken`.
- Cor escolhida da paleta. Sem cor no pedido, o servidor usa a cor da paleta menos usada pelos projetos do usuário.
- Ordem manual. Projeto novo entra no fim.
- Não há limite de produto: o Agentis é gratuito. Existem só travas contra abuso, para um usuário não sobrecarregar o servidor: teto de 1.000 projetos ativos por usuário (`LIMITS.projects`, o 1.001º responde 409 `project_limit`) e 60 criações de projeto por hora por usuário (429 com `Retry-After`). Ninguém de uso normal chega perto.

## RN-44 Mover workflow

- Mover para outro projeto ou para "Sem projeto" não altera `revision`, `updatedAt`, `document` nem a miniatura, e não publica evento no SSE.
- O projeto de destino precisa ser do mesmo dono e estar ativo; senão, 404.
- Mover vários de uma vez é tudo ou nada (até 100 workflows por pedido).

## RN-45 Criar, duplicar e restaurar com projeto

- Criar aceita `projectId`. No painel, o projeto vem do filtro aberto.
- Duplicar mantém o projeto do original.
- Restaurar um workflow excluído o devolve ao projeto dele se o projeto estiver ativo; senão, ele volta para "Sem projeto".

## RN-46 Excluir projeto

- Pede confirmação com o nome e quantos workflows passam para "Sem projeto". Os workflows nunca são excluídos junto.
- A exclusão é branda: o projeto some das listas e os workflows dele aparecem em "Sem projeto" (a leitura trata `project_id` de projeto excluído como nulo). O toast "Desfazer" fica 8 s (`UNDO_WINDOW_MS`) e `POST /api/projects/:id/restore` vale por 1 hora: os workflows voltam ao projeto, exceto os que foram movidos para outro lugar nesse meio tempo.
- Depois de 1 hora, a limpeza apaga o projeto de vez e o `on delete set null` zera o `project_id` que restou.
- Restaurar com o nome já tomado por outro projeto ativo responde 409 `project_name_taken`.
- Não existe pelo MCP.

Código: `apps/api/src/projects`, `packages/core/src/projects`, `apps/web/src/features/projects`.

## RN-47 Removida

Removida em 2026-12-02: exportação substituída pelas skills por MCP (RN-48). O número fica para não renumerar as outras regras.

## RN-48 Workflows como skills do MCP

- Cada workflow com pelo menos um agente vira uma skill do servidor MCP (extensão `io.modelcontextprotocol/skills`), usada no Claude Code como `/agentis:<nome>`. Workflow sem agente não aparece.
- Nome da skill: minúsculas, números e hífen, até 64 caracteres. Com o cabeçalho `X-Agentis-Project`, é o nome do workflow; sem o cabeçalho, workflow dentro de projeto é `<projeto>-<workflow>` e workflow sem projeto é `<workflow>`. Nome repetido ganha `-2`, `-3` na ordem de criação.
- O cabeçalho aceita id, nome ou slug do projeto e restringe a lista a esse projeto. Projeto inexistente, excluído ou de outra conta responde 404.
- Dono: o catálogo traz só os workflows do dono do token, nos escopos `read` e `write`. Nada de outro usuário aparece nem é lido.
- Conteúdo: `SKILL.md` (time, agentes, por onde começar e mapa de delegação), `agents/<slug>.md`, `skills/<slug>.md` e os arquivos de apoio em `skills/<slug>/`. A sessão principal assume o agente de entrada e aciona os sub-agentes; sub-agente não aciona outro.
- Limites do Claude Code: 100 skills por servidor (as 100 primeiras por data de criação), 100 KB por arquivo e 400 KB por skill. Workflow acima disso fica fora da lista, com aviso no log da API.
- O catálogo é montado a cada requisição (o servidor não guarda sessão) e a resposta traz `ttlMs` de 60 s.

Código: `packages/core/src/team-skill`, `apps/api/src/mcp/skills`, `docs/mcp.md`.

## RN-49 Compartilhar na comunidade

- Só o dono liga ou desliga. Outro usuário: 404.
- Precisa de pelo menos 1 agente (422 `listing_empty`). Cópia vinculada não pode ser compartilhada (409 `workflow_linked`); desvinculada, é um workflow comum e pode.
- Ligar cria a listagem (ou reativa a existente, mantendo id, link e estrelas). Desligar esconde a listagem; ela não é apagada.
- Workflow excluído (mesmo na janela de 1 hora) conta como não compartilhado. Quando o original é apagado de vez, a listagem é apagada junto e as cópias viram workflows comuns.
- O diálogo avisa que tudo do workflow (instruções, skills e arquivos) fica visível para qualquer pessoa com conta, e que não se deve pôr segredo.

## RN-50 Cópia vinculada

- Importar cria um workflow do importador, no projeto escolhido (ou "Sem projeto"), com o documento atual do original, `source_listing_id` e `source_revision`. `lastEditSource` nasce `import`. Conta na cota de workflows e de armazenamento (RN-15).
- Sincronização por puxada: enquanto a listagem estiver compartilhada e o original existir, ao listar, abrir, consultar a revisão, duplicar ou ler pelo MCP, a cópia recebe o documento, o nome e a descrição do original quando a revisão dele for maior. A revisão da cópia sobe 1, `lastEditSource` vira `community` e o SSE publica `updated`. A sincronização ignora a cota de armazenamento (a cópia nunca fica de fora por falta de espaço).
- Listagem desligada ou original excluído: a cópia não muda mais ("congelada"). Religar retoma.
- Cópia vinculada é só leitura: salvar, `apply_ops`, editar pelo MCP e renomear respondem 409 `workflow_linked`. Mover de projeto, duplicar e excluir são permitidos; a duplicata é um workflow comum.
- Restaurar uma cópia excluída quando já existe outra cópia vinculada da mesma listagem: ela volta como workflow comum (desvinculada).
- Desvincular (`POST /api/workflows/:id/detach`) zera o vínculo; o workflow vira comum e editável. Não tem volta. É idempotente: num workflow comum devolve o resumo, sem mudar a revisão.
- Uma cópia vinculada ativa por pessoa e listagem (409 `already_imported`, com `workflowId`). O dono não importa o próprio (409 `own_listing`; use Duplicar).
- Trava contra abuso: 30 importações por hora por usuário (429 com `Retry-After`).

## RN-51 Estrela

- Uma por pessoa por listagem; dar de novo não muda nada (idempotente), tirar também.
- O dono não dá estrela no próprio (409 `own_listing`). Listagem desligada: 404.
- As estrelas ficam guardadas quando a listagem é desligada e voltam ao religar. Ao excluir a conta, as estrelas dela são apagadas e descontadas da contagem das listagens.

## RN-52 Página Comunidade

- Lista as listagens ligadas cujo original não está excluído. Ordem padrão: mais estrelas (empate: liberado mais recente). Opção "Recentes", por data em que foi liberado. Busca por nome e descrição.
- Cada item: nome, descrição, autor, estrelas, cópias vinculadas, contagem de agentes e skills, miniatura, se eu dei estrela, se é meu, e o id da minha cópia vinculada, se houver.
- O detalhe traz agentes (nome, descrição, papel) e skills (nome, descrição); instruções e arquivos só depois de importar.

## RN-53 Link

- O link é `/app/comunidade/<id da listagem>`. Sem login, vai ao login e volta. Listagem desligada ou inexistente: "Este workflow não está disponível na comunidade." (404 na API, sem dizer de quem é).

Código: `apps/api/src/community`, `packages/core/src/community`, `apps/web/src/features/community`.

## RN-54 Sala ao vivo

- A IA abre uma execução com `live_start`, relata com `live_report` e fecha com `live_finish` (MCP, escopos `read` e `write`). A página Ao vivo mostra as execuções do próprio usuário; outro usuário não vê nem relata (o `runId` dele responde "Run not found").
- Com `workflowId` (precisa ser do dono do token), a execução nasce com o time do workflow em repouso e só aceita agentes dele, pelo slug ou pelo nome (sem acento e sem caixa). Sem `workflowId`, cada agente novo entra com a próxima cor da paleta.
- Relato sem agente precisa de `note`. `status` omitido vira `working` na primeira vez. `done` leva o progresso a 100; `progress` é limitado a 0..100.
- Um relato pode levar vários agentes (`agents`), aplicados em ordem e gravados juntos: se um falha, nada é gravado. Nota sem agente não muda o status de ninguém. Agente fora do time é recusado com os slugs válidos e, se só um combinar com as palavras do nome enviado, com a sugestão dele.
- Ao concluir: quem estava `working` ou `waiting` vira `done` (execução concluída), `failed` (falhou) ou volta a `idle` (cancelada). Execução concluída não aceita mais relato.
- Limites por usuário: 20 execuções guardadas (as concluídas mais antigas saem primeiro), 8 em andamento (a mais antiga é cancelada para abrir espaço), 300 entradas e 40 agentes por execução, textos cortados em 600 caracteres. Execuções sem atividade há 24 h somem.
- Na página, "Fechar" (concluída), "Encerrar simulação" ou "Parar de acompanhar" (em andamento) tiram a execução da sala; sem execuções, a página volta ao estado vazio.
- Tudo fica em memória na API: reiniciar apaga as execuções. Vale para uma instância da API.

Código: `packages/core/src/live`, `apps/api/src/live`, `apps/api/src/mcp/tools/live.ts`, `apps/web/src/features/live`.
