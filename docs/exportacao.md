# Exportação para `.zip`

Código: `packages/core/src/export` (funções puras, sem React; o runtime vem de `packages/runtime`) e a tela em `apps/web/src/features/export`. Regras: RN-12, RN-13 e RN-20 em `docs/regras-de-negocio.md`. Formatos conferidos na documentação oficial de cada ferramenta em 2026-11-30.

## Fluxo

1. `buildExportBundle(workspace, destinos, { app, exportedAt })` valida, prepara, gera, junta e devolve `Result<ExportBundle, ExportError>`.
2. `zipBundle(bundle, pasta)` devolve os bytes do `.zip` (fflate, data fixa nas entradas, então bytes iguais para conteúdo igual). O diálogo passa como pasta o nome do arquivo sem `.zip`: tudo sai dentro de `<nome>/`, para não espalhar arquivos ao descompactar. Quem usa move o conteúdo dessa pasta (com as ocultas: `.agentis`, `.claude`, `.agents`...) para a raiz do projeto.
3. `buildFileTreePreview(bundle.files)` alimenta a prévia da árvore no diálogo; `formatFileTree` desenha em texto.
4. `ExportDialog` (`⌘E`, botão Exportar; `⇧⌘S` abre direto no modo `.agent`) chama `findBlockingIssues` (lista clicável que leva ao nó), `buildExportBundle` a cada mudança de destino e, ao salvar, de novo com a hora do momento. Grava por `FileGateway.saveFile` (download no navegador). Os destinos marcados ficam em `settings.exportTargets`.

Etapas de `buildExportBundle`:

- Sem destino: erro `no-targets`.
- Erro de validação (`validateWorkspace`, exceto `slug-duplicated`, que a exportação resolve): erro `blocked` com a lista de itens. Workspace vazio cai aqui (`workspace-empty`).
- `prepareExport` normaliza o workspace: slugs válidos, únicos e sem nome reservado; quebras de linha LF; sem BOM, NUL nem surrogate solto; arquivos de apoio inválidos ou repetidos descartados com aviso.
- Cada destino gera `{ files, warnings }` a partir do mesmo plano.
- `mergeFiles` junta tudo: mesmo caminho com mesmo conteúdo vira um arquivo; conteúdos diferentes no mesmo caminho (ou caminhos que só diferem em maiúsculas) dão erro `path-conflict`; caminho com `..`, `/` no início, `\`, segmento vazio ou terminado em `.` dá `unsafe-path`.
- Acrescenta `.agentis/LEIA-ME.md` e `.agentis/<slug-do-workspace>.agent` (o mesmo formato do Salvar, reimportável).
- Ordena por caminho (comparação por unidade de código, sem locale).

## O que cada destino gera

| Destino                     | Agentes                     | Skills                                   | Instruções raiz |
| --------------------------- | --------------------------- | ---------------------------------------- | --------------- |
| Claude Code (`claude-code`) | `.claude/agents/<slug>.md`  | `.claude/skills/<slug>/SKILL.md` + apoio | `CLAUDE.md`     |
| Codex + AGENTS.md (`codex`) | `.codex/agents/<slug>.toml` | `.agents/skills/<slug>/SKILL.md` + apoio | `AGENTS.md`     |
| Cursor (`cursor`)           | `.cursor/agents/<slug>.md`  | `.agents/skills/<slug>/SKILL.md` + apoio | `AGENTS.md`     |
| Gemini CLI (`gemini-cli`)   | `.gemini/agents/<slug>.md`  | `.agents/skills/<slug>/SKILL.md` + apoio | `GEMINI.md`     |

Sempre presentes: `.agentis/LEIA-ME.md` e `.agentis/<workspace>.agent`.

### Agentes

| Campo          | Claude Code                   | Codex                                    | Cursor                | Gemini CLI            |
| -------------- | ----------------------------- | ---------------------------------------- | --------------------- | --------------------- |
| `name`         | slug                          | slug                                     | slug                  | slug                  |
| `description`  | sim                           | sim                                      | sim                   | sim                   |
| `model`        | valor ou `inherit`            | valor; omitido se vazio ou `inherit`     | valor ou `inherit`    | valor ou `inherit`    |
| `tools`        | lista com vírgulas, se houver | não                                      | não                   | não                   |
| `color`        | cor do agente                 | não                                      | não                   | não                   |
| `kind`         | não                           | não                                      | não                   | `local`               |
| Skills ligadas | `skills:` (lista de slugs)    | seção no fim de `developer_instructions` | seção no fim do corpo | seção no fim do corpo |

Corpo do agente = instruções em Markdown. Fora do Claude Code, se o agente tem skills ligadas, o fim do texto ganha a seção "Skills deste agente": "Use somente as skills abaixo...", com o nome (`$slug` no Codex), o caminho do `SKILL.md` e a descrição. Agente sem skill não ganha seção (não há restrição a declarar).

### Skills

`<pasta>/<slug>/SKILL.md` com frontmatter só de `name` (igual à pasta) e `description`: o conjunto portável entre Claude Code, Codex, Cursor, Gemini e a especificação Agent Skills. Corpo = instruções. Se há arquivos de apoio, o corpo termina com a seção "Arquivos de apoio" com links relativos. Arquivos de apoio vão em `<pasta>/<slug>/<caminho>`.

### Instruções raiz (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`)

Cada arquivo tem o conteúdo inteiro dentro de um bloco delimitado:

```
<!-- agentis:begin -->
...índice de agentes e skills...
<!-- agentis:end -->
```

O arquivo do Agentis só tem o bloco. Se o projeto já tem o arquivo, o usuário mescla à mão (o `LEIA-ME.md` explica) e, numa nova exportação, troca só o bloco. O texto do usuário que entra no bloco tem `<`, `*`, `_`, crase e colchetes escapados, então não consegue fechar o bloco nem quebrar a lista.

`AGENTS.md` é igual para Codex e Cursor (o índice não cita caminho de agente, só de skill), por isso sai uma vez só quando os dois são escolhidos. `CLAUDE.md` e `GEMINI.md` têm o índice completo e não dependem de `@AGENTS.md`, então funcionam sozinhos.

## Delegação entre agentes (RN-25, RN-30 a RN-42)

Igual nos quatro destinos. O plano de exportação (`prepareExport`) leva, por agente, `role`, `delegates`, `callers`, `descendants`, `height`, `level`, `inCycle` e `reachable`, e no plano `delegation.cycles`, `delegation.chains` e `options` (as `exportOptions` do workflow, RN-40). Fonte: `docs/pesquisa/delegacao-2026-11-30.md` e `docs/pesquisa/runtime-cli-2026-12.md`. O fluxo sempre funciona, em qualquer ferramenta: o que muda é quanto o runtime consegue garantir.

Dois modos, escolhidos no diálogo (`exportOptions.delegationMode`):

- **Despacho central (padrão).** Todo agente vira sub-agente de nível 1 (a raiz inclusive) e só a sessão principal aciona. Cada raiz ganha a skill de entrada `agentis-<raiz>` (idêntica em `.claude/skills` e `.agents/skills`). Sub que precisa de outro termina a resposta com um bloco ` ```agentis-delegar ` e o principal despacha, registrando cada despacho no runtime (`bus_dispatch`), que conta profundidade, repetição e total.
- **Sessões novas (avançado).** Cada delegação abre uma sessão nova e sem interface da CLI (`agentis delegar iniciar | esperar | resultado | cancelar`), em segundo plano, e a filha pode delegar de novo. Verificado para Claude Code e Codex. Entram `.agentis/agentes/<slug>.md` (persona usada quando a ferramenta não tem arquivo de agente) e o protocolo "Delegação por sessão nova".

Arquivos de agente por destino: `.claude/agents`, `.codex/agents`, `.cursor/agents` e `.gemini/agents`, com todos os agentes (a raiz inclusive). No Claude Code, todo agente que não é raiz ganha `disallowedTools: Agent`; a raiz ganha `Agent(<alcançáveis>)` quando `tools` está preenchido (RN-13).

### Quadro de coordenação e runtime no zip

Com o quadro ligado (padrão) o zip traz o runtime sem dependências (Node 18+): `.agentis/bin/agentis.mjs`, `.agentis/lib/*.mjs`, `.agentis/config/<ferramenta>/` (modelos de ganchos e MCP, nunca gravados nos arquivos da ferramenta), `.agentis/agentis.json` (mapa do grafo e limites efetivos), `.agentis/manifesto.json` (sha256 de `bin/` e `lib/`) e `.agentis/.gitignore` (ignora `bus/`, `run/`, `logs/`, `tarefas/` e `backup/`; o estado de identidade e de limites das sessões fica fora do projeto, em `~/.agentis/<hash-da-raiz>/`, e `confiar` guarda a aprovação do runtime). Com delegação, o runtime de despacho vai mesmo com o quadro desligado. Workspace sem delegação e sem quadro gera a saída de antes (RN-40). O runtime mora em `packages/runtime` (`npm run embed -w @agentis/runtime` regenera `src/generated/assets.ts`).

### O que cada ferramenta garante (RN-42)

| Garantia                                       | Claude Code                         | Codex                                                                                    | Cursor                               | Gemini CLI                           |
| ---------------------------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------ |
| Despacho central                               | Sim (não verificado com a CLI real) | Sim (não verificado com a CLI real)                                                      | Sim (não verificado com a CLI real)  | Sim (não verificado com a CLI real)  |
| Sessões novas                                  | Sim, verificado                     | Sim, verificado                                                                          | Não disponível                       | Não disponível                       |
| Bloqueio antes de editar                       | Bloqueia (gancho)                   | Bloqueia (não verificado) em `apply_patch`, em projeto confiável e com ganchos aprovados | Só protocolo                         | Só protocolo                         |
| Impede editar arquivo que já tinha mudança sua | Bloqueia (linha de base automática) | Bloqueia (não verificado) nas mesmas condições                                           | Só protocolo                         | Só protocolo                         |
| Edição por comando de shell                    | Detecta depois                      | Detecta depois                                                                           | Detecta depois, se rodar `reconcile` | Detecta depois, se rodar `reconcile` |
| Se você editar durante a sessão                | Bloqueia a próxima edição           | Bloqueia (não verificado) a próxima edição por `apply_patch`                             | Só protocolo                         | Só protocolo                         |

"Não verificado" marca o que ainda não foi provado com a CLI real (despacho central e ganchos do Codex). A tabela vem de uma constante só (`packages/core/src/export/team/coverage.ts`); o diálogo, o LEIA-ME e este arquivo mostram as mesmas linhas.

- Índice (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`): agentes com delegação ganham `Papel`, `Delega para` e `Acionado por` (só quando existem). O `AGENTS.md` continua igual para Codex e Cursor.
- LEIA-ME: seções "Delegação entre agentes", tabela de garantia, permissões concedidas e como confiar nos ganchos do Codex.
- Diálogo: painel "Delegação", interruptor do quadro, profundidade, tabela de garantia por destino marcado e, em "Sessões novas", tempo por delegação, comandos liberados e rede no sandbox do Codex.
- Ciclo não trava a geração; a mesma entrada gera os mesmos arquivos.

## Decisões e pontos incertos

Itens marcados com (?) vêm de documentação que não foi possível confirmar por completo.

- Vínculo agente e skill: só o Claude Code tem (`skills:`). Nos outros, a melhor aproximação documentada é citar as skills nas instruções do agente. O campo `skills:` do Claude só pré-carrega; sem ele o agente ainda pode chamar skills pela ferramenta `Skill`.
- Skills duplicadas: com Claude Code mais qualquer outro destino, as skills saem em `.claude/skills` e `.agents/skills` (o Claude Code não lê `.agents/skills`). O LEIA-ME avisa. O Cursor lê as duas pastas e pode listar cada skill duas vezes (?).
- Cursor (?): `cursor.com/docs` passou a redirecionar para `docs.grok.com`, que documenta o "Grok Build Agents Window". Os caminhos `.cursor/agents` e `.agents/skills` batem com isso e com a busca web, mas a equivalência 1:1 com o Cursor IDE não foi confirmada. Se `.cursor/agents` não for lido, o Cursor ainda lê `.claude/agents` (se Claude Code também for exportado) e o `AGENTS.md`. `tools` e `skills` do formato Claude não existem no Cursor e por isso não são exportados.
- Gemini CLI (?): o banner da documentação diz que o Antigravity CLI substituiu a CLI no tier gratuito em 2026-06-18; os caminhos do Antigravity não foram verificados. A documentação não descreve vínculo agente e skill. `tools` fica de fora porque os nomes de ferramenta do Gemini diferem dos do Claude. O Gemini só lê `AGENTS.md` com `context.fileName`, por isso é gerado um `GEMINI.md` próprio. Não geramos `.gemini/settings.json` para não sobrescrever a configuração do usuário.
- Codex: não há `.codex/skills` na documentação oficial; as skills vão em `.agents/skills`. Não geramos `config.toml`. `sandbox_mode`, `approval_policy` e `mcp_servers` não são sobrescritos pelo arquivo do agente, então não são gerados.
- Codex, modelo: o exemplo da documentação usa um nome de modelo que não deve ser copiado; o modelo só sai se o usuário preencheu.
- `.agentis/LEIA-ME.md` em vez de `README.md` na raiz: o conteúdo do zip vai para a raiz do projeto e um `README.md` sobrescreveria o do usuário.
- Slugs: reservados `synced` e prefixo `anthropic-skills` (Claude Code) e nomes de dispositivo do Windows (`con`, `prn`, `aux`, `nul`, `com1-9`, `lpt1-9`) viram `app-<slug>`. Repetidos viram `<slug>-2`. Toda troca gera aviso `slug-renamed`.
- Arquivo de apoio cujo caminho coincide com a pasta de outro arquivo da mesma skill é descartado, porque não dá para extrair os dois.
- Arquivo de apoio cujo caminho final (`.claude/skills/<slug>/<caminho>`) não passa em `isSafeExportPath` é descartado com aviso `file-skipped`, em vez de derrubar a exportação. O domínio já recusa segmento terminado em `.`, e o limite de caminho é 300.
- O `.agent` do zip usa o slug do workspace sem nomes reservados do Windows (`con` vira `app-con`).

## Escape de texto

- YAML: texto só com letras, números, espaço e `, . ( ) / _ + -` e que não seja palavra reservada vai sem aspas; todo o resto vai como string com aspas duplas no estilo JSON (que é YAML válido), com `U+0085`, `U+2028`, `U+2029` e `DEL` escapados.
- TOML: valores curtos em string básica; `developer_instructions` em string multilinha básica (`"""`), com `\` escapado, controles como `\uXXXX` e sequências de três ou mais aspas escapadas.
- Os testes fazem a ida e volta com `yaml` e `smol-toml` para uma lista de textos difíceis (aspas, dois-pontos, `#`, `---`, booleanos, números, multilinha, emoji, controles).

## Avisos (`ExportWarning`)

| Código                | Quando                                                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `workspace-issue`     | aviso do `validateWorkspace` (skill sem agente, skill acima de 500 linhas, agente com mais de 32 skills)                                                                                   |
| `slug-renamed`        | slug trocado na exportação                                                                                                                                                                 |
| `file-skipped`        | arquivo de apoio inválido, repetido ou que colide com pasta                                                                                                                                |
| `size-limit`          | `CLAUDE.md` acima de 200 linhas; `AGENTS.md` acima de 32 KiB (Codex); descrições de skills somando mais de 8.000 caracteres (Codex)                                                        |
| `model-shared`        | agente com modelo e mais de um destino, ou com alias de modelo do Claude (sonnet, opus, haiku, fable, claude-*) e algum destino além do Claude Code (RN-12); a mensagem nomeia os destinos |
| `tools-claude-only`   | agente com ferramentas e algum destino além do Claude Code (RN-13)                                                                                                                         |
| `delegation-cut`      | a cadeia mais longa sem repetir agente passa da profundidade escolhida; o despacho além dela será recusado em execução                                                                     |
| `tools-extended`      | `tools` do Claude Code ganhou `Agent(...)`, `mcp__agentis-bus__*` ou `Bash` por causa da delegação (RN-13)                                                                                 |
| `sessions-tool`       | sessões novas pedidas e a ferramenta marcada (Cursor, Gemini) não as tem verificadas                                                                                                       |
| `board-protocol-only` | quadro ligado e a ferramenta (Cursor, Gemini) só tem protocolo, sem bloqueio automático                                                                                                    |

Os avisos também entram no fim do `LEIA-ME.md`.

## Determinismo (RN-20)

Mesmo workspace e mesmos destinos geram os mesmos arquivos, na mesma ordem, com LF e uma única quebra no final. Só `exportedAt` muda: ele vai no `savedAt` do `.agent` e na data do `LEIA-ME.md`. A ordem dos destinos informados não altera o resultado. O zip usa data fixa (2000-01-01) e nível 6, então os bytes também repetem.

## Para adicionar um destino

1. Crie `packages/core/src/export/targets/<destino>.ts` com `generate(plan)` e o `ExportTarget`.
2. Registre em `targets/index.ts` e inclua o id em `EXPORT_TARGET_IDS` (`packages/core/src/types.ts`).
3. Teste os caminhos, o frontmatter e o conteúdo em `targets/targets.test.ts`.
4. Atualize este arquivo e o texto do `LEIA-ME` (`emit/readme.ts`).
