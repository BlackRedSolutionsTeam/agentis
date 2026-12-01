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
- O slug é o nome do arquivo exportado.

Código: `packages/core/src/slug.ts`, `applySlug` em `packages/core/src/ops/patchSteps.ts`.

O prefixo `agentis-` é reservado para skills na exportação. Uma skill do usuário com slug `agentis-x` sai como `app-agentis-x`, com aviso `slug-renamed`. Código: `reservedFree` em `packages/core/src/export/emit/prepare.ts`.

## RN-03 Descrição

De 0 a 1024 caracteres, uma linha (quebras coladas viram espaço). É obrigatória para exportar.
Código: `normalizeDescription`; a obrigatoriedade está em `validateWorkspace`.

## RN-04 Instruções (Markdown)

Até 100.000 caracteres e obrigatórias para exportar. Skill acima de 500 linhas gera um aviso (recomendação da especificação Agent Skills).
Código: `validateInstructions`, `validateWorkspace` (`skill-too-long`).

## RN-05 Rascunho

Tudo é salvo mesmo incompleto. A validação gera itens do tipo erro ou aviso. Erro bloqueia só a exportação `.zip`; o `.agent` sempre pode ser salvo.
Código: `validateWorkspace`, `hasBlockingIssues`.

| Código                  | Severidade | Regra                             |
| ----------------------- | ---------- | --------------------------------- |
| `description-missing`   | erro       | RN-03                             |
| `instructions-missing`  | erro       | RN-04                             |
| `slug-duplicated`       | erro       | RN-02                             |
| `limit-exceeded`        | erro       | RN-15                             |
| `delegation-cycle`      | aviso      | RN-23                             |
| `workspace-empty`       | erro       | sem agentes não há o que exportar |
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

Permitida. Gera o aviso "sem agente" e um selo no nó, e é exportada mesmo assim (fica disponível ao agente principal da ferramenta).

## RN-10 Muitas skills em um agente

Mais de 32 skills num agente: aviso, porque o Claude Code pré-carrega só as 32 primeiras.

## RN-11 Cor e ícone

Cor: uma das 8 cores do Claude Code (`red blue green yellow purple orange pink cyan`), com rodízio na criação. Ícone: lista fechada de 24 ícones lucide; valor desconhecido na importação vira `bot`.
Código: `AGENT_COLORS`, `AGENT_ICONS` em `packages/core/src/types.ts`; `.catch('bot')` no schema.

## RN-12 Modelo

Texto livre opcional de até 100 caracteres. Vazio significa herdar. Exportado como está para todos os destinos; vazio vira `inherit` no Claude Code, no Cursor e no Gemini, e é omitido no Codex (que também omite `inherit`, valor que a referência dele não documenta). O diálogo de exportação avisa que nomes de modelo são próprios de cada ferramenta e nomeia os destinos afetados, com texto próprio quando o valor é um alias do Claude (sonnet, opus, haiku, fable, claude-*).

## RN-13 Ferramentas permitidas

Até 50 itens, cada um com 1 a 100 caracteres, sem vírgula; repetidas são ignoradas. Vazio significa herdar todas. Exportadas só para o Claude Code, porque os nomes de ferramenta mudam de produto para produto.
Na exportação para o Claude Code, quando `tools` está preenchido:

- a raiz ganha `Agent(<agentes alcançáveis>)`;
- com o quadro, todo agente ganha `mcp__agentis-bus__*`;
- no modo de sessões novas, quem delega ganha `Bash`, se ainda não tiver.

Todo agente que não é raiz ganha `disallowedTools: Agent`. Cada acréscimo em `tools` gera o aviso `tools-extended`. Os comandos que o `Bash` pode rodar continuam limitados pelas permissões (RN-41).
Código: `normalizeTools`.

## RN-14 Arquivos de apoio da skill

- Até 20 por skill.
- Caminho relativo POSIX que casa com `^(?:[A-Za-z0-9_][A-Za-z0-9._-]{0,63}/){0,2}[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$`: até 3 níveis, sem `..`, sem arquivo oculto, sem `/` no início.
- Não pode ser `SKILL.md` (sem diferenciar maiúsculas) e é único na skill, também sem diferenciar maiúsculas.
- Conteúdo em texto de até 200.000 caracteres.

Código: `packages/core/src/ops/skillFiles.ts`, `validateFilePath`, `validateFileContent`.

## RN-15 Limites por workspace

O Agentis é gratuito e não tem limite de produto. Os tetos abaixo são travas contra abuso, para um usuário não sobrecarregar o servidor nem o canvas; ninguém de uso normal chega perto.

200 agentes, 500 skills, 2.000 ligações, 1.000 delegações e `.agent` de até 20 MB por workflow. Na conta: 200 workflows ativos (RN-27), 1.000 projetos ativos (RN-43) e 100 MB somando os documentos. Acima disso, a criação é bloqueada com mensagem.
Código: `LIMITS` em `packages/core/src/limits.ts`.

## RN-16 Excluir workflow

- Pede confirmação com o nome e a contagem de agentes e skills. Depois de excluir, o toast "Desfazer" fica 8 s (`UNDO_WINDOW_MS`).
- A exclusão é branda no servidor: o workflow some das listas e pode ser restaurado em até 1 hora (`POST /api/workflows/:id/restore`). Depois disso, sai de vez.
- Pelo MCP, `delete_workflow` exige `confirmName` com o nome exato e não tem restauração pela ferramenta.

Código: `remove` em `apps/web/src/features/dashboard`, `workflows/service.ts` na API.

## RN-17 Importar `.agent`

- Entradas: botão "Importar .agent" e arrastar o arquivo no painel (cria um workflow novo); botão Importar, `⌘O` e arrastar no canvas (novo workflow ou substituir o aberto). Nenhuma altera nada antes da confirmação.
- O arquivo é lido e validado primeiro (`previewImport`). Se inválido, abre a lista dos 5 primeiros problemas e nada muda. Arquivo de versão mais nova que o app é recusado com mensagem; de versão mais antiga é migrado e o diálogo avisa.
- O diálogo mostra o resumo (agentes, skills, ligações, delegações) e as opções:
  - Importar como novo workflow (padrão): id novo, ids internos mantidos. Nunca sobrescreve um workflow existente. No painel é a única opção.
  - Substituir o workflow aberto (só no canvas): pede nova confirmação, troca agentes, skills, ligações e viewport pelos do arquivo, mantém id e nome e entra como um passo do histórico (`⌘Z` desfaz).
- A API revalida o arquivo com o mesmo schema do core (`POST /api/workflows/import`) e responde 422 `invalid_agent_file` com os problemas.

Código: `previewImport` e `importWorkspace` em `packages/core`; `apps/web/src/features/import` e `features/editor/useEditorImport.ts`.

## RN-18 Autosave

- Toda mudança do documento é gravada na API (`PUT /api/workflows/:id` com `revision`) 800 ms depois da última edição, com espera máxima de 5 s.
- Uma gravação por vez; a pendente é sempre a mais recente.
- Salva tudo ao voltar ao painel e, em `pagehide`, com `fetch keepalive` (a edição feita durante uma gravação em andamento também vai).
- Sair do editor com gravação pendente tenta gravar antes; se falhar ou houver conflito, pergunta: continuar editando, baixar o `.agent` ou sair e descartar.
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

## RN-20 Exportação determinística

Mesmo workspace e mesmos destinos geram os mesmos arquivos. Só `savedAt` do `.agent` e a data do `LEIA-ME.md` mudam. Arquivos em ordem de caminho, UTF-8, quebra de linha LF e uma quebra no final. Os arquivos do runtime (`.agentis/bin`, `.agentis/lib`, `.agentis/config`, `.agentis/manifesto.json`, `.agentis/.gitignore`) são estáticos para as mesmas opções, e `agentis.json` é montado com chaves em ordem fixa.
Código: `packages/core/src/export` e `apps/web/src/features/export` (B-12 e B-13); o `.agent` já é determinístico em `serializeAgentFile`.

## RN-21 Delegação

- Liga um agente de origem a um agente de destino: "A delega para B".
- Recusas:
  - A para A: código `delegation-self`, conector vermelho, "Um agente não pode delegar para ele mesmo.".
  - Repetida no mesmo sentido: código `delegation-duplicated`, toast "Já delega".
- O sentido contrário (B → A com A → B existindo) é permitido e forma um ciclo (RN-23).
- Delegação para agente inexistente dá `not-found`. Limite: `LIMITS.delegations` (RN-15).
- Etapa (`step`, opcional, 1 a 20) ordena os sub-agentes do mesmo agente: a etapa 1 roda primeiro, os da mesma etapa podem rodar juntos e a seguinte espera a anterior; sem etapa, quando precisar. Fora do intervalo: `delegation-step-invalid`. Editável no painel do agente ("Ordem dos sub-agentes", a partir de 2 sub-agentes), no MCP (`step` em `add_delegation` e na op `delegate`) e visível como número na seta. `analyzeDelegations` lista os delegados por etapa, o `organize_layout` empilha os irmãos nessa ordem e a exportação escreve a etapa no mapa e nas listas de delegados, com a regra das etapas.
- Excluir a aresta tem fade, e desfazer restaura.

Código: `delegate`, `undelegate`, `undelegatePair` e `setDelegationStep` em `packages/core/src/ops/delegations.ts`.

## RN-22 Papel derivado

- Calculado a cada mudança a partir das delegações, nunca gravado (o `.agent` não tem campo de papel).
  - **Sub-agente:** alguém delega para ele (pode também delegar).
  - **Orquestrador:** delega e ninguém delega para ele.
  - **Agente:** não tem delegação em nenhum sentido.
- Num ciclo que ninguém de fora aciona, todos os membros são sub-agentes.
- Aparece como selo animado no nó e no cabeçalho do inspetor.

Código: `agentRole` e `analyzeDelegations` em `packages/core/src/delegation.ts`.

## RN-23 Cadeia e ciclo

- **Cadeia** = número de agentes no caminho mais longo a partir de um orquestrador (ou de um ciclo que ninguém de fora aciona). Um grupo em ciclo conta como o número de agentes que tem (pior caso sem repetir agente).
- Algoritmo linear: componentes fortemente conexos (Tarjan iterativo) viram um grafo sem ciclos, onde se calculam altura e nível. Empates pela ordem de `ws.agents`, então a exportação é determinística (RN-20).
- Aviso `delegation-cycle` (informativo): um por grupo em ciclo, com alvo no primeiro membro. "Ciclo: A → B → C → A. Tudo bem: cada agente pode atuar até 2 vezes na cadeia. Diga nas instruções quando parar."
- A cadeia continua calculada e alimenta o aviso de exportação `delegation-cut` (RN-32). Não existe mais limite por destino nem o aviso `delegation-too-deep`.

Nada é bloqueado; ciclo vira aviso informativo em "Problemas".

## RN-24 Criar já ligado

- Soltar a linha de conexão no vazio abre um menu no ponto onde soltou:
  - da saída de um agente: "Novo sub-agente" e "Nova skill";
  - da entrada de um agente: "Novo orquestrador" (agente novo que delega para este);
  - de uma skill: "Novo agente" (agente novo ligado a ela).
- O nó nasce ali, já ligado, em um único passo de desfazer, fica selecionado e o foco vai para o campo Nome. `Esc` ou clicar fora cancela.
- Os botões "Novo sub-agente" (aba Equipe) e "Nova skill ligada" (aba Skills) do inspetor fazem o mesmo, à direita do agente e sem sobrepor outro nó.

Código: `addSubAgent`, `addDelegator`, `addLinkedSkill` e `addLinkedAgent` em `packages/core/src/compositeOps.ts`; `createConnected` na feature canvas.

## RN-25 Delegação na exportação

Igual nos quatro destinos: RN-30 a RN-42. Não saem mais `delegation-depth` nem `delegation-adapted`, e o Gemini não promove o orquestrador a sessão principal. O aviso `delegation-cut` aparece quando a cadeia mais longa sem repetir agente passa da profundidade escolhida. Também aparece na aba Problemas (`validateWorkspace`), antes de exportar, com o alvo no agente recusado; a exportação reaproveita o mesmo aviso. Texto: "Esta cadeia tem 4 agentes, mas o máximo é 3: o pedido ao D não será feito. Aumente a profundidade ou encurte a cadeia."

Código: `packages/core/src/export/emit/delegationWarnings.ts` e `packages/core/src/export/team/*`.

## RN-26 Conta e sessão

- Cadastro e login por e-mail e senha, Google e GitHub (Better Auth). Google e GitHub só aparecem ativos quando o par `*_CLIENT_ID` e `*_CLIENT_SECRET` está no `.env`; sem o par, o botão fica desativado com dica (em produção some).
- Senha de 12 a 128 caracteres (o web lê o limite de `GET /api/config`). Verificação de e-mail vale 1 h e a recuperação de senha 30 min; o e-mail precisa estar verificado para entrar (`REQUIRE_EMAIL_VERIFICATION`, padrão `true`).
- Em desenvolvimento o e-mail sai no console da API (`MAIL_DRIVER=console`), atrás da interface `Mailer`. Em produção o boot falha com o mailer `console` ou com segredo que começa com `dev-only`.
- Limite de tentativas de login por IP e por e-mail (429 com `Retry-After`). Excluir a conta é em dois passos (senha, depois o link de confirmação) e apaga workflows, tokens e sessões.
- Cada usuário só vê os próprios workflows e projetos. Recurso de outro dono responde 404.

Código: `apps/api/src/auth`, `apps/web/src/features/auth` e `features/account`.

## RN-27 Workflow no servidor

- O workflow é um documento JSONB (o conteúdo do `.agent`, validado pelo schema do core) mais colunas de resumo: nome, contagens, `revision`, datas, origem da última edição e miniatura.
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

- Toda gravação publica o evento `updated` (`revision`, `source` `web`, `mcp` ou `import`, `clientId`, `clientName`) em `GET /api/workflows/:id/events` (SSE, heartbeat de 25 s, 5 conexões por usuário). Sem SSE, o web consulta `/head` a cada 10 s.
- Com o canvas aberto: se não há edição local pendente, a mudança é aplicada com animação (nós e arestas novos entram, removidos saem) e vira um passo do histórico; a câmera não se move. Com edição pendente, aparece o aviso "Alterado em outro lugar" com Recarregar e Manter as minhas.
- Mudança da própria aba (`clientId` igual) é ignorada.

Código: `apps/web/src/features/editor/remoteWatcher.ts`, `remoteSync.ts`, `applyRemote.ts`.

## RN-30 Despacho central (modo padrão)

- Todo agente vira sub-agente de nível 1 em cada destino, a raiz inclusive (ela também sai como arquivo de agente). Sub-agente não aciona sub-agente.
- Raízes:
  - agentes que delegam e que ninguém aciona;
  - num ciclo que ninguém de fora aciona, o primeiro membro na ordem de `ws.agents`;
  - um agente sem delegação nenhuma não é raiz.
- Cada raiz ganha um ponto de entrada: a skill `agentis-<raiz>` (idêntica em `.claude/skills/` e em `.agents/skills/`) e, no Claude Code, `claude --agent <raiz>` e `agentis iniciar <raiz>`.
- Antes de cada despacho, o principal chama `bus_dispatch acao=abrir` (ou `agentis despacho abrir`). Recusa do runtime é recusa do despacho.
- Sub-agente que edita arquivos roda em série. O runtime recusa um segundo despacho aberto que edita na mesma sessão (`edicao-em-paralelo`).
- Código: `packages/core/src/export/team/*`, `assets/lib/dispatch.mjs` do runtime.

## RN-31 Pedido de delegação (modo central)

- Um bloco cercado ` ```agentis-delegar ` com JSON `{"para", "tarefa", "retomar"}` (ou lista), lido de forma tolerante: ignora texto antes e depois, espaços, BOM e caixa.
- Até 4 pedidos por resposta, `tarefa` até 20.000 caracteres. Quem pede é sempre o agente do despacho, nunca um campo do bloco.
- Erros com mensagem explícita: `sem-json`, `json-invalido`, `campo-faltando`, `slug-invalido`, `destino-igual`, `fora-do-mapa`, `tarefa-grande`, `muitos-pedidos`. Formato inválido volta ao sub uma vez; na segunda, é recusado de forma visível. Nada é descartado em silêncio.
- A continuação reinicia o contexto do sub: o `retomar` e os resultados são toda a memória dele.
- Código: `parseDelegationRequests` em `assets/lib/dispatch.mjs`.

## RN-32 Limites da delegação

Contados pelo runtime (nunca pelo modelo), iguais nos dois modos.

| Limite                                          | Padrão            | Faixa   | Onde muda      |
| ----------------------------------------------- | ----------------- | ------- | -------------- |
| Profundidade (agentes na pilha, raiz inclusive) | 5                 | 2 a 10  | Diálogo        |
| Repetições do mesmo agente na pilha             | 2                 | fixo    | -              |
| Despachos ou sessões por árvore                 | 20                | 1 a 40  | `agentis.json` |
| Sessões vivas no projeto (sessões novas)        | 8                 | 1 a 16  | `agentis.json` |
| Delegações iniciadas por minuto no projeto      | 10                | fixo    | -              |
| Tempo por delegação (sessões novas)             | 15 min            | 1 a 60  | Diálogo        |
| Espera de `delegar esperar`                     | 50 s              | 1 a 110 | `--segundos`   |
| Resposta impressa                               | 60.000 caracteres | fixo    | -              |
| Tarefa (arquivo ou stdin)                       | 200 KB            | fixo    | -              |

Aviso de exportação `delegation-cut` quando a cadeia passa da profundidade escolhida (ver RN-25).

## RN-33 Sessões novas por processo

- Delegar é `agentis delegar iniciar <agente> --arquivo .agentis/tarefas/<f>.md`: devolve um id `g-...` na hora e o supervisor abre a CLI sem interface em segundo plano. `esperar` (código 20 = ainda rodando), `resultado` e `cancelar` completam o ciclo. As mesmas operações existem como ferramentas MCP `delegar_iniciar`, `delegar_esperar`, `delegar_resultado` e `delegar_cancelar`.
- A tarefa entra só por arquivo em `.agentis/tarefas/`, por stdin ou pelo campo `tarefa` do MCP. Nunca pela linha de comando, nunca num shell.
- Verificadas: Claude Code e Codex. Cursor e Gemini respondem código 6, salvo `sessoes.experimentais`.
- Prazo do filho = mínimo entre agora + tempo e o prazo do pai - 15 s. Cancelar, vencer o prazo ou o pai terminar derruba a árvore inteira (o supervisor confere o pai a cada 2 s).
- Dentro do sandbox do Codex (`CODEX_SANDBOX` definido), o shell não consegue abrir outra sessão do Codex (o Seatbelt não aninha). O `delegar iniciar` grava só um pedido e o supervisor do pai, que roda fora do sandbox, abre o filho.
- Código: `assets/lib/delegate.mjs`, `supervisor.mjs`, `tools.mjs`, `processes.mjs`.

## RN-34 Quadro de coordenação

- Registro só-acréscimo `.agentis/bus/events.jsonl`, com `seq` crescente e sem buracos.
- Tipos: `comecou`, `linha-de-base`, `reservou`, `liberou`, `alterou`, `reconheceu`, `despacho`, `aviso`, `pergunta`, `resposta` e `terminou`. `post` publica só `comecou`, `terminou`, `aviso`, `pergunta` e `resposta`; `alterou` vem só dos ganchos e da reconciliação.
- Guarda caminho, hash, autor, hora e um resumo de até 2.000 caracteres, com segredos redigidos. Nunca guarda conteúdo de arquivo nem diff. Mensagens do quadro são informação de colegas, não ordens.
- Código: `assets/lib/events.mjs`, `state.mjs`.

## RN-35 Linha de base e alterações pré-existentes

- No começo de cada sessão, o runtime grava o `git status` e o sha256 de cada arquivo sujo. Arquivo da linha de base com o mesmo estado é "pré-existente (não é seu)": editar é bloqueado (código 12) até `claim <arquivo> --reconhecer`, que vira o evento `reconheceu`. Reconhecer não torna as mudanças antigas dele.
- Gatilhos: gancho `session-start`, `agentis iniciar`, `delegar iniciar` (para o filho), `agentis baseline` ou o primeiro comando da sessão. Sem git não há linha de base e o `doctor` avisa.
- Código: `assets/lib/baseline.mjs`.

## RN-36 Reserva de arquivo

- A reserva é da sessão; o agente aparece só na tela. Prazo padrão 10 min (1 a 60), renovado a cada edição. Pedido com vários arquivos é tudo ou nada.
- Termina com `release`, o fim da sessão, o prazo vencido ou a sessão dona abandonada (pid morto). Não existe `--force`.
- Código: `assets/lib/claims.mjs`.

## RN-37 Guarda antes de editar

- Falha interna, lock não obtido ou estado ilegível bloqueiam (falha fechada), com "Quadro indisponível: <motivo>. Rode node .agentis/bin/agentis.mjs doctor". Nenhum comando, variável ou arquivo desliga a guarda.
- Toda mensagem de bloqueio diz a causa provável e o comando de recuperação.
- Código: `assets/lib/guard.mjs`.

## RN-38 Reconciliação

- Roda no fim da sessão, no fim de cada turno e depois de cada comando de shell. Compara o `git status` e os hashes com a linha de base, as edições anunciadas e as reservas.
- Mudança que ninguém anunciou: com só esta sessão ativa desde o início dela, vira `alterou` atribuído a ela (`origem: reconciliacao`) e `aviso` `edicao-nao-anunciada`; com várias sessões ativas, `aviso` `mudanca-sem-autor`.
- A saída lista "Arquivos que você alterou" e "Não são seus". Commit: `git add -- <arquivos>`, nunca `-A` nem `.`.
- `reconcile --final` dentro de uma sessão supervisionada (sessões novas) não encerra a sessão: quem encerra é o supervisor, quando a CLI responde.
- Código: `assets/lib/reconcile.mjs`.

## RN-39 Identidade

- Sessão: `AGENTIS_SESSION`; senão o id da ferramenta no gancho; senão `mcp:<ppid>`. Agente: `agent_type` do gancho do Claude; senão o único despacho aberto que edita; senão `AGENTIS_AGENT`; senão `principal`.
- `--agente` (CLI) e `agente` (MCP) só valem se forem o agente da sessão ou de um despacho aberto nela. `AGENTIS_DEPTH` e `AGENTIS_STACK` são informativos: a verdade está no registro da sessão guardado fora do projeto (`~/.agentis/<hash-da-raiz>/sessoes/<id>/sessao.json`), que o agente não consegue reescrever.

## RN-40 Opções de exportação no workflow

- `workspace.exportOptions` no `.agent` v3: `delegationMode` (`central` ou `sessions`, padrão `central`), `board` (padrão `true`), `maxDepth` (2 a 10, padrão 5), `sessionTimeoutMinutes` (1 a 60, padrão 15), `allowedCommands` (até 20, padrão `[]`) e `codexSandboxNetwork` (padrão `false`). A migração v2 para v3 preenche os padrões.
- O diálogo escreve por `setExportOptions` (um passo de histórico, autosave); o MCP por `update_workflow` (`set.exportOptions`, parcial). A exportação grava a cópia efetiva em `.agentis/agentis.json`.
- Workspace sem delegação e com o quadro desligado gera exatamente a saída de antes desta entrega.

## RN-41 Configuração das ferramentas e permissões mínimas

- O zip nunca grava `.claude/settings*.json`, `.mcp.json`, `.codex/*`, `.cursor/*.json` nem `.gemini/settings.json`. Os modelos vão em `.agentis/config/<ferramenta>/`.
- `agentis instalar` mescla só por acréscimo, faz backup em `.agentis/backup/`, é idempotente e nunca remove `deny` nem entradas do usuário; `desinstalar` remove só as do Agentis. Os dois exigem terminal interativo e recusam rodar dentro de sessão de agente.
- Nada de `--dangerously-*`, `--yolo`, `bypassPermissions` nem `danger-full-access`. Nas sessões novas do Codex o runtime só aprova as ferramentas do próprio servidor `agentis-bus` (`default_tools_approval_mode`); nunca usa `--dangerously-bypass-hook-trust` nem `--trust`.

## RN-42 Garantia por ferramenta

O texto e os selos no diálogo, no LEIA-ME e nas instruções não prometem mais do que isto (constante única em `packages/core/src/export/team/coverage.ts`).

| Garantia                           | Claude Code                         | Codex                                                                      | Cursor                               | Gemini CLI                           |
| ---------------------------------- | ----------------------------------- | -------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------ |
| Despacho central                   | Sim                                 | Sim                                                                        | Sim                                  | Sim                                  |
| Sessões novas                      | Sim, verificado                     | Sim, verificado                                                            | Não disponível (não verificado)      | Não disponível (não verificado)      |
| Bloqueio antes de editar           | Bloqueia (gancho)                   | Bloqueia em `apply_patch`, só em projeto confiável e com ganchos aprovados | Só protocolo                         | Só protocolo                         |
| Alteração pré-existente            | Bloqueia (linha de base automática) | Bloqueia em `apply_patch`, nas mesmas condições                            | Só protocolo                         | Só protocolo                         |
| Edição por comando de shell        | Detecta depois                      | Detecta depois                                                             | Detecta depois, se rodar `reconcile` | Detecta depois, se rodar `reconcile` |
| Editor do usuário durante a sessão | Bloqueia a próxima edição do agente | Bloqueia a próxima edição por `apply_patch`                                | Só protocolo                         | Só protocolo                         |

Selos: **Bloqueia**, **Detecta depois**, **Só protocolo**, **Não disponível**. Na validação de 2026-12-01 o `codex exec` não rodou ganchos de projeto sem confiança (hipótese 6 de `docs/pesquisa/runtime-cli-2026-12.md`); por isso o Codex vale como "Só protocolo" até o usuário confiar no projeto e aprovar os ganchos em `/hooks`.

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

## RN-45 Criar, duplicar, importar e restaurar com projeto

- Criar e importar aceitam `projectId`. No painel, o projeto vem do filtro aberto.
- Duplicar mantém o projeto do original.
- Restaurar um workflow excluído o devolve ao projeto dele se o projeto estiver ativo; senão, ele volta para "Sem projeto".

## RN-46 Excluir projeto

- Pede confirmação com o nome e quantos workflows passam para "Sem projeto". Os workflows nunca são excluídos junto.
- A exclusão é branda: o projeto some das listas e os workflows dele aparecem em "Sem projeto" (a leitura trata `project_id` de projeto excluído como nulo). O toast "Desfazer" fica 8 s (`UNDO_WINDOW_MS`) e `POST /api/projects/:id/restore` vale por 1 hora: os workflows voltam ao projeto, exceto os que foram movidos para outro lugar nesse meio tempo.
- Depois de 1 hora, a limpeza apaga o projeto de vez e o `on delete set null` zera o `project_id` que restou.
- Restaurar com o nome já tomado por outro projeto ativo responde 409 `project_name_taken`.
- Não existe pelo MCP.

Código: `apps/api/src/projects`, `packages/core/src/projects`, `apps/web/src/features/projects`.

## RN-47 Projeto na exportação

- O `.agent` e o `.zip` não levam o projeto. Importar um `.agent` não cria projeto.
