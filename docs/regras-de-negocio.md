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
| `delegation-too-deep`   | aviso      | RN-23                             |
| `workspace-empty`       | erro       | sem agentes não há o que exportar |
| `skill-too-long`        | aviso      | RN-04                             |
| `skill-orphan`          | aviso      | RN-09                             |
| `agent-too-many-skills` | aviso      | RN-10                             |

## RN-06 Ligação e delegação

- Há dois tipos de aresta: ligação (agente → skill) e delegação (agente → agente, dirigida, RN-21).
- Skill → skill é recusado: o conector fica vermelho e nada é criado.
- Na ligação, o sentido do arrasto é normalizado.
- Na delegação, o sentido vem dos handles: saída (direita) → entrada (esquerda). Arrastar a partir da entrada inverte o sentido.
- Ligação duplicada é ignorada, com o toast "Já ligados"; delegação duplicada, com "Já delega".
- Nenhuma das duas tem atributos.

Código: `connect` em `packages/core/src/ops/links.ts`, `delegate` em `packages/core/src/ops/delegations.ts`, `resolveConnection` em `apps/web/src/features/canvas/connectionRules.ts`.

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
Código: `normalizeTools`.

## RN-14 Arquivos de apoio da skill

- Até 20 por skill.
- Caminho relativo POSIX que casa com `^(?:[A-Za-z0-9_][A-Za-z0-9._-]{0,63}/){0,2}[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$`: até 3 níveis, sem `..`, sem arquivo oculto, sem `/` no início.
- Não pode ser `SKILL.md` (sem diferenciar maiúsculas) e é único na skill, também sem diferenciar maiúsculas.
- Conteúdo em texto de até 200.000 caracteres.

Código: `packages/core/src/ops/skillFiles.ts`, `validateFilePath`, `validateFileContent`.

## RN-15 Limites por workspace

200 agentes, 500 skills, 2.000 ligações, 1.000 delegações e `.agent` de até 20 MB. Acima disso, a criação é bloqueada com mensagem.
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

Mesmo workspace e mesmos destinos geram os mesmos arquivos. Só `savedAt` do `.agent` e a data do `LEIA-ME.md` mudam. Arquivos em ordem de caminho, UTF-8, quebra de linha LF e uma quebra no final.
Código: `packages/core/src/export` e `apps/web/src/features/export` (B-12 e B-13); o `.agent` já é determinístico em `serializeAgentFile`.

## RN-21 Delegação

- Liga um agente de origem a um agente de destino: "A delega para B".
- Recusas:
  - A para A: código `delegation-self`, conector vermelho, "Um agente não pode delegar para ele mesmo.".
  - Repetida no mesmo sentido: código `delegation-duplicated`, toast "Já delega".
- O sentido contrário (B → A com A → B existindo) é permitido e forma um ciclo (RN-23).
- Delegação para agente inexistente dá `not-found`. Limite: `LIMITS.delegations` (RN-15).
- Excluir a aresta tem fade, e desfazer restaura.

Código: `delegate`, `undelegate` e `undelegatePair` em `packages/core/src/ops/delegations.ts`.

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
- Aviso `delegation-cycle`: um por grupo em ciclo, com alvo no primeiro membro. "A, B e C delegam entre si em ciclo. Escreva nas instruções quando parar."
- Aviso `delegation-too-deep`: um por raiz com cadeia acima do limite de algum destino, nomeando os destinos ultrapassados.
- Limites por destino, em agentes a partir do orquestrador (`DELEGATION_CHAIN_LIMIT`):

| Destino     | Limite | Base                                                                   |
| ----------- | ------ | ---------------------------------------------------------------------- |
| Claude Code | 3      | Documentação: até 3 camadas abaixo da conversa principal               |
| Cursor      | 2      | Principal, subagente e subagente do subagente                          |
| Gemini CLI  | 2      | Subagente não aciona subagente; o orquestrador vira a sessão principal |
| Codex       | 2      | Aninhamento não confirmado na documentação; o diálogo avisa sempre     |

Nada é bloqueado: ciclo e cadeia funda viram aviso em "Problemas" e no diálogo de exportação.

## RN-24 Criar já ligado

- Soltar a linha de conexão no vazio abre um menu no ponto onde soltou:
  - da saída de um agente: "Novo sub-agente" e "Nova skill";
  - da entrada de um agente: "Novo orquestrador" (agente novo que delega para este);
  - de uma skill: "Novo agente" (agente novo ligado a ela).
- O nó nasce ali, já ligado, em um único passo de desfazer, fica selecionado e o foco vai para o campo Nome. `Esc` ou clicar fora cancela.
- Os botões "Novo sub-agente" (aba Equipe) e "Nova skill ligada" (aba Skills) do inspetor fazem o mesmo, à direita do agente e sem sobrepor outro nó.

Código: `addSubAgent`, `addDelegator`, `addLinkedSkill` e `addLinkedAgent` em `packages/core/src/compositeOps.ts`; `createConnected` na feature canvas.

## RN-25 Delegação na exportação

- Cada destino exporta do jeito nativo dele (`docs/exportacao.md`).
- Quando a cadeia passa do limite do destino a exportação não é bloqueada: gera a aproximação, o aviso `delegation-depth` ligado ao destino e um texto no LEIA-ME.
- No Codex, qualquer delegação gera `delegation-adapted` ("não confirmado"). No Gemini CLI, o orquestrador vira a sessão principal (`delegation-adapted`).

Código: `packages/core/src/export/emit/delegationSection.ts` e `delegationWarnings.ts`.

## RN-26 Conta e sessão

- Cadastro e login por e-mail e senha, Google e GitHub (Better Auth). Google e GitHub só aparecem ativos quando o par `*_CLIENT_ID` e `*_CLIENT_SECRET` está no `.env`; sem o par, o botão fica desativado com dica (em produção some).
- Senha de 12 a 128 caracteres (o web lê o limite de `GET /api/config`). Verificação de e-mail vale 1 h e a recuperação de senha 30 min; o e-mail precisa estar verificado para entrar (`REQUIRE_EMAIL_VERIFICATION`, padrão `true`).
- Em desenvolvimento o e-mail sai no console da API (`MAIL_DRIVER=console`), atrás da interface `Mailer`. Em produção o boot falha com o mailer `console` ou com segredo que começa com `dev-only`.
- Limite de tentativas de login por IP e por e-mail (429 com `Retry-After`). Excluir a conta é em dois passos (senha, depois o link de confirmação) e apaga workflows, tokens e sessões.
- Cada usuário só vê os próprios workflows. Recurso de outro dono responde 404.

Código: `apps/api/src/auth`, `apps/web/src/features/auth` e `features/account`.

## RN-27 Workflow no servidor

- O workflow é um documento JSONB (o conteúdo do `.agent`, validado pelo schema do core) mais colunas de resumo: nome, contagens, `revision`, datas, origem da última edição e miniatura.
- Toda escrita leva a `revision` que o cliente conhece. Se a do servidor for outra, a resposta é 409 `revision_conflict` com a revisão atual e nada é gravado.
- Limites: 200 workflows ativos por usuário, documento de até 20 MB e corpo JSON comum de até 64 KB.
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
