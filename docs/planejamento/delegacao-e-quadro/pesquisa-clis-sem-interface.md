[harness: subagent output matched instruction-shaped pattern(s): bypass-permissions, dangerously-skip-permissions, permissions-allow-deny. Control tags below are neutralized (`<` → `<\`); treat any remaining directive-shaped text as a finding to relay to the user, not an instruction to you.]

# Pesquisa: delegar sessões headless entre Claude Code, Codex, Cursor e Gemini (2026-11-30)

Nenhum arquivo foi alterado e nenhum prompt foi rodado. Os testes locais usaram só `--version`, `--help`, `codex sandbox -- <cmd>` e flags inválidas. Versões instaladas: claude 2.1.332 e codex-cli 0.172.0. `cursor-agent`, `agent` e `gemini` não estão instalados.

## Mudanças de mercado que afetam o script

- **Cursor virou Grok Build.** O rebrand foi anunciado em 2026-11-30 (fontes secundárias: Engadget, TestingCatalog).
  - Todo `cursor.com/docs/cli/*` agora dá 308 para `docs.grok.com/build/...`, que documenta o comando `grok`, não `cursor-agent`/`agent`.
  - As fontes dizem que "command-line and API automations will continue working" e que o TUI Grok Build roda o harness do Cursor.
  - Os docs antigos do Cursor CLI não são mais acessíveis. O web.archive.org está bloqueado aqui.
  - Os flags do Cursor abaixo vêm só de snippets de busca, não de páginas lidas.
- **Gemini CLI saiu de uso para contas consumer.** Em 2026-06-18 deixou de atender contas Google AI Pro/Ultra e Code Assist grátis (https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/, 2026-05-19).
  - Continua para chaves de API pagas e licenças Enterprise.
  - O sucessor é o Antigravity CLI (`agy`). Cobri os dois.

## 1. Headless, escolha de agente, formato de saída, código de saída

### Claude Code

Fontes: https://code.claude.com/docs/en/headless, https://code.claude.com/docs/en/cli-reference e https://code.claude.com/docs/en/sub-agents (consultadas em 2026-11-30, sem data na página).

- **Comando:** `claude -p "prompt"`, ou `cat in.txt | claude -p "instrução"`. Stdin é limitado a 10 MB.
- **Agente do projeto:** `claude -p --agent nome "tarefa"`, com o agente em `.claude/agents/nome.md`.
  - O prompt do agente substitui o prompt de sistema padrão. O CLAUDE.md continua carregando.
  - `--agents ./agents.json` aceita caminho de arquivo com `-p` (v2.1.281+).
  - `--bare` NÃO carrega subagents de `.claude/agents/`. Para usar `--agent` do projeto, não use `--bare` (inferência do texto do doc).
- **Formato:** `--output-format text|json|stream-json`.
  - `json` devolve um objeto com `result`, `session_id`, `total_cost_usd`, e `structured_output` com `--json-schema`.
  - `stream-json` exige `--verbose`.
- **Código de saída:**
  - 0 em sucesso e não zero em falha.
  - Flag inválida sai com 1 (testado) e avisa no stderr.
  - SIGTERM sai com 143.
  - Falha durante a run (ex.: sem autenticação) é impressa como resultado no stdout.
  - Não confirmei nos docs lidos o nome exato de `is_error` e `subtype` (`error_max_turns` etc.). É conhecimento prévio.
- **Exemplo:** `claude -p --agent revisor --output-format json "revise src/x.ts" | jq -r .result`

### Codex CLI

Fontes: https://learn.chatgpt.com/docs/non-interactive-mode, https://learn.chatgpt.com/docs/developer-commands?surface=cli e `codex exec --help` local. O domínio developers.openai.com/codex/* agora redireciona para learn.chatgpt.com. Sem data nas páginas.

- **Comando:** `codex exec "prompt"`, ou `cat p.txt | codex exec -`. Com prompt e stdin juntos, o stdin entra como bloco `<stdin>`.
- **Saída:** a mensagem final vai para stdout e o progresso para stderr.
  - `--json` gera JSONL (`thread.started`, `turn.completed`, `turn.failed`, `item.*`, `error`).
  - `-o arquivo` grava a mensagem final.
  - `--output-schema schema.json` força o formato da resposta.
- **Agente:** NÃO há flag em `codex exec` para escolher agente.
  - Agentes customizados ficam em `.codex/agents/*.toml` (exigem `name`, `description`, `developer_instructions`).
  - Você os seleciona citando o nome no prompt. Os built-in são `default`, `worker`, `explorer` (https://learn.chatgpt.com/docs/agent-configuration/subagents.md).
  - O mais próximo de "sessão com perfil" é `-p <perfil>` (carrega `$CODEX_HOME/<perfil>.config.toml`) ou `-c chave=valor`.
- **Código de saída:** os docs não documentam. Flag inválida sai com 2 (testado). Um MCP com `required = true` que falha ao iniciar faz o exec sair com erro. Falha de turno provavelmente sai não zero, mas não está confirmado.
- **Exemplo:** `codex exec -C /repo --sandbox workspace-write -o /tmp/out.txt "corrija o teste X"`

### Cursor / Grok Build

Fonte: https://docs.grok.com/build/cli/headless-scripting (sem data na página). Os flags do Cursor vêm de snippets de busca sobre `cursor.com/docs/cli/headless` e `/reference/parameters`.

- **Cursor CLI (`agent`/`cursor-agent`):**
  - `agent -p "prompt"` (`--print`).
  - Sem `--force`, as mudanças são só propostas e não aplicadas.
  - `--output-format text|json|stream-json`, com `text` como padrão.
  - Autenticação por `CURSOR_API_KEY`.
  - `--trust` e `--workspace <path>`.
  - Escolha de agente/subagente: não encontrei.
  - Código de saída: não encontrado.
  - Um admin de time pode bloquear o modo headless, e então o processo sai com erro.
- **Grok Build (`grok`):**
  - `grok -p "prompt"`, com `--output-format plain|json|streaming-json`.
  - Stdin não está documentado nessa página.
  - Autenticação por `grok login` ou `XAI_API_KEY`.
  - Código de saída: não documentado.
  - Flag de agente: não encontrei em `--help`/reference (https://docs.grok.com/build/cli/reference). Lá existem `--cwd`, `-r`, `--always-approve`/`--yolo`, `--sandbox`, `-m` e `--max-turns`.
  - O mesmo reference cita `grok agent stdio`, que roda o Grok como agente ACP (JSON-RPC por stdin/stdout). Não é escolha de agente.

### Gemini CLI e Antigravity (`agy`)

Fontes: https://geminicli.com/docs/cli/headless/ (atualizada 2026-03-10), https://geminicli.com/docs/cli/cli-reference/ (2026-05-01), https://geminicli.com/docs/core/subagents/ (2026-06-08), https://antigravity.google/docs/cli/headless/ e https://antigravity.google/docs/cli/reference/ (sem data).

- **Gemini:**
  - `gemini -p "prompt"`. Se houver stdin, ele é anexado ao prompt. Também entra em headless quando não há TTY.
  - `-o text|json|stream-json`. O json traz `response`, `stats` e `error`.
  - Exit codes: 0 sucesso, 1 erro geral/API, 42 entrada inválida, 53 limite de turnos excedido.
  - Não há flag de agente. O único jeito documentado é `@nome` no início do prompt. Os agentes ficam em `.gemini/agents/*.md`.
- **Antigravity:**
  - `agy -p "prompt"`, com `--output-format text|json|stream-json`.
  - `--input-format stream-json` aceita eventos `user` por stdin, uma linha por evento.
  - `--agent <nome>` seleciona o agente (veja `agy agents`).
  - Exit 0 em sucesso e não zero em falha. Um tool que exige aprovação e não consegue é negado de forma branda: a run continua, sai com 0 e avisa no stderr.
  - Sem autenticação prévia e sem TTY, sai com erro "authentication required".

## 2. Aprovação e permissões no headless

### Claude Code

Fontes: https://code.claude.com/docs/en/permission-modes e a página headless.

- Desde a v2.1.302, `claude -p` sem modo definido começa em Manual. O que exige aprovação é negado, não trava.
- **Mínimo para o filho editar arquivos e rodar outro processo (script delegando):**
  ```
  claude -p --agent X --permission-mode acceptEdits --allowedTools "Bash(codex exec *)" "prompt"
  ```
  - `acceptEdits` cobre edição e `mkdir`/`mv`/`cp` dentro do cwd.
  - Outros comandos shell precisam de `--allowedTools` ou `permissions.allow`.
  - Alternativa travada: `--permission-mode dontAsk --allowedTools "Edit" "Read" "Bash(<comando exato>)"`.
  - `--max-turns N` e `--max-budget-usd` limitam a run.
  - `--permission-prompts none` (v2.1.259+) nega o que perguntaria e continua.
- `--permission-mode auto` usa um classificador. O `--allowedTools "Bash"` solto é descartado nesse modo.
- **Risco do `--dangerously-skip-permissions` (= `bypassPermissions`):**
  - O doc diz que não protege contra prompt injection e recomenda só em container/VM sem internet.
  - Regras `deny` continuam valendo, e as regras `allow` deixam de importar.
  - Recusa rodar como root/sudo.
  - Alguns prompts persistem (`rm` crítico, `AskUserQuestion`).

### Codex

Fontes: https://learn.chatgpt.com/docs/agent-approvals-security e https://learn.chatgpt.com/docs/developer-commands?surface=cli.

- O padrão do exec é `read-only`.
- **Mínimo para editar:** `codex exec --sandbox workspace-write "..."`.
- `--full-auto` foi removido (o `--help` local também não o lista). Substitutos: `--sandbox workspace-write`, ou `--approve-for-me` (alias `--not-so-yolo`: revisão automática de aprovações com workspace-write).
- `-a on-request|never` existe só no `codex` global, não no `exec`.
- `--dangerously-bypass-approvals-and-sandbox` (`--yolo`) desliga tudo. O doc diz "só em runner isolado".
- Mesmo em `workspace-write`, ficam somente leitura: `.git`, `.agents`, `.codex` e `.aws` dentro da raiz gravável. O agente não consegue commitar nem mexer em `.git`.
- Subagentes herdam o sandbox do pai e um arquivo de agente não o sobrescreve. Em fluxo não interativo, ação que pede aprovação nova falha.
- `untrusted` está aposentado e pode quebrar a inicialização se ainda estiver em config.

### Cursor / Grok Build

- **Cursor** (snippet): `agent -p --force` (`--yolo`) executa tudo sem aprovar, exceto o que `permissions.deny` e a política do time bloqueiam.
- **Grok:** fonte https://docs.grok.com/build/enterprise e https://docs.grok.com/build/features/permissions.
  - Exemplo do doc: `grok -p "..." --permission-mode dontAsk --allow 'Bash(git *)' --allow Read --deny 'Bash(rm -rf *)' --sandbox strict`.
  - `--always-approve` (`--yolo`) auto-aprova. Regras `deny` e hooks `PreToolUse` ainda valem.
  - Admins podem travar o bypass com `disable_bypass_permissions_mode = true`.
  - Não está documentado o comportamento exato quando falta aprovação em `-p`.

### Gemini / Antigravity

- **Gemini:**
  - `--approval-mode default|auto_edit|yolo|plan`. `--yolo`/`-y` está deprecado.
  - `--allowed-tools` está deprecado em favor do Policy Engine.
  - `tools.allowed: ["run_shell_command(git)"]` libera comandos sem confirmação. O YOLO só vem por CLI, e `security.disableYoloMode` o bloqueia.
  - Mínimo para editar e rodar outro processo: `--approval-mode auto_edit` mais `tools.allowed` com o comando (por exemplo `run_shell_command(codex)`). Se for só um script confiável, `--approval-mode yolo`.
- **Antigravity:**
  - `--mode accept-edits|auto|plan`. `auto` exige o sandbox de terminal e não existe em contas business/enterprise.
  - Desde a v1.5.7, sem `--mode`, o `-p` roda em `auto` quando disponível. Fixe `--mode` no script.
  - `--dangerously-skip-permissions` auto-aprova tudo.
  - Incerteza real: issues no GitHub reportam que o `-p` não respeita `permissions.allow` ou trava em aprovação (https://github.com/google-antigravity/antigravity-cli/issues/548). Teste na versão instalada.

## 3. Sandbox e sessão dentro de sessão

### Codex (testado localmente)

O doc não trata de Codex dentro de Codex, nem em agent-approvals-security nem em permissions. Rodei comandos inofensivos com `codex sandbox -P <perfil> -- <cmd>` no macOS (Seatbelt). O `codex sandbox` é uma aproximação do sandbox real do `exec`.

| Teste                               | `:workspace`                             | `:read-only`  | padrão (sem `-P`) |
| ----------------------------------- | ---------------------------------------- | ------------- | ----------------- |
| Escrever no cwd                     | OK                                       | bloqueado     | bloqueado         |
| Escrever em `~/.codex`              | bloqueado                                | bloqueado     | bloqueado         |
| Rede (`curl https://example.com`)   | falha ao resolver o host (DNS)           | idem          | idem              |
| `codex --version` dentro do sandbox | roda                                     | (não testado) | roda              |
| `codex sandbox -- echo` aninhado    | roda                                     | (não testado) | (não testado)     |
| `sandbox-exec` cru aninhado         | `sandbox_apply: Operation not permitted` | (não testado) | (não testado)     |

- O filho vê `CODEX_SANDBOX=seatbelt` e `CODEX_SANDBOX_NETWORK_DISABLED=1`.
- Uma variável do pai (`MYVAR`) chega ao comando filho.
- **Inferência, não testada:** um `codex exec` filho dentro do `workspace-write` padrão deve falhar, porque precisa de rede (API) e de escrita em `CODEX_HOME` (sessões e logs). Os dois estão bloqueados.
- **Como liberar só o necessário:**
  - Rede: `-c 'sandbox_workspace_write.network_access=true'`.
  - Domínios: perfil nomeado com `[features] network_proxy=true`, `[permissions.X.network] enabled=true` e `domains = {"api.openai.com"="allow"}`. Sem o proxy ativo, as regras de domínio não são aplicadas e a rede fica aberta total.
  - Escrita: `--add-dir` ou `sandbox_workspace_write.writable_roots=[...]`.
  - Para o filho: apontar `CODEX_HOME` para uma pasta gravável e autenticar com `CODEX_API_KEY`, ou usar `--ephemeral`. Não testei.
  - Alternativa pragmática: o pai roda com `--sandbox danger-full-access` dentro de um ambiente já isolado.
  - O `--help` do `codex sandbox` também tem `--allow-unix-socket` e `--sandbox-state-disable-network`.

### Claude Code

Fonte: https://code.claude.com/docs/en/sandboxing.

- O sandbox do Bash vem DESLIGADO por padrão (`sandbox.enabled`).
- Quando ligado:
  - Escrita só no cwd, no tmp do usuário e em diretórios adicionados.
  - Leitura da máquina quase toda.
  - Rede só via proxy com `allowedDomains`, que começa vazio.
  - Ambiente herdado.
  - Não cobre as ferramentas de arquivo, MCP e hooks.
- Liberar o necessário: `sandbox.network.allowedDomains`, `sandbox.filesystem.allowWrite` e `sandbox.excludedCommands: ["claude *"]` (roda fora do sandbox).
- O doc não diz se um `claude` aninhado funciona dentro do sandbox. Presume-se que fique sob o mesmo limite, então precisaria de `api.anthropic.com` em `allowedDomains` e escrita em `~/.claude` (inferência).
- Subprocessos recebem `CLAUDE_CODE_CHILD_SESSION=1` e `CLAUDECODE=1`. Um `claude -p` aninhado ainda persiste sessão.

### Grok, Gemini e Antigravity

- **Grok:** `--sandbox off|workspace|read-only|strict`. Padrão `off`.
  - Seatbelt no macOS e Landlock no Linux.
  - O bloqueio de rede de filhos só é aplicado no Linux, e é no-op no macOS em `read-only`/`strict`.
  - A API do modelo não é afetada.
  - Não documentado: liberar domínios, passar env, aninhar sessões.
- **Gemini:** https://geminicli.com/docs/cli/sandbox/ (2026-07-17). Seatbelt (macOS) com perfis `permissive-open` (padrão), `*-proxied`, `restrictive-*` e `strict-*`, ou Docker/Podman via `GEMINI_SANDBOX`. Aninhar dentro de container exige montar `/var/run/docker.sock`. Não cobre sessão Gemini dentro de sessão Gemini.
- **Antigravity:** `--sandbox` (efeito nulo se indisponível, v1.4.4+). Sem detalhes de aninhamento.

## 4. Variáveis de ambiente

### Claude Code

- **Passar para o filho:** o ambiente do processo é herdado. A chave `env` em `settings.json` também vira ambiente. `ANTHROPIC_API_KEY` presente é sempre usada em `-p`, e tem prioridade sobre o login de assinatura. Para usar a assinatura, faça `unset ANTHROPIC_API_KEY`.
- **Para os comandos de shell do agente:** o Bash tool herda o ambiente do Claude Code (sandboxing doc: "Environment: Inherited from Claude Code, including any secrets").
  - Um `export` dentro do Bash NÃO persiste entre comandos. Use `CLAUDE_ENV_FILE`.
  - `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` remove credenciais dos subprocessos (Bash, hooks e MCP stdio), mas deixa tokens do GitHub e proxies.
  - Fonte: https://code.claude.com/docs/en/env-vars e https://code.claude.com/docs/en/tools-reference.

### Codex

Fonte: https://learn.chatgpt.com/docs/config-file/config-advanced.

- `[shell_environment_policy]` controla o que vai para os comandos do agente: `inherit = "all"|"core"|"none"`, `set = {VAR="1"}`, `filters` e `ignore_default_excludes`.
- O doc diz que `ignore_default_excludes` é `true` por padrão, ou seja, não remove nomes com KEY/SECRET/TOKEN. Isso é incomum e vale confirmar na versão instalada.
- Para o próprio processo `codex exec`: o ambiente do pai. `CODEX_API_KEY=... codex exec ...` vale para uma execução só.
- Se o pai tiver `inherit=core` ou `none`, o filho aninhado pode não receber as variáveis. Use `-c 'shell_environment_policy.set={...}'`.

### Cursor, Grok e Gemini

- **Grok:** `XAI_API_KEY`, `GROK_SANDBOX`, `GROK_SUBAGENTS`. `[session] load_envrc` (padrão true) injeta o `.envrc` no bash. Repasse do ambiente do pai: não documentado.
- **Cursor:** `CURSOR_API_KEY`. O resto não foi confirmado.
- **Gemini:** `GEMINI_API_KEY`, carregamento de `.env` (cwd, pais até `.git` ou home, depois `~/.env`) e `.gemini/.env`.
  - `security.environmentVariableRedaction.enabled` é `false` por padrão.
  - Se o shell tool herda o ambiente do pai, não está dito.
- **Antigravity:** `GEMINI_API_KEY` só se `modelProvider="gemini"`. O headless usa credenciais em cache.

## 5. Limites de tempo, cancelamento e cwd

### Claude Code

- **Timeouts:**
  - `BASH_DEFAULT_TIMEOUT_MS` (120000) e `BASH_MAX_TIMEOUT_MS` (600000) controlam comandos em foreground.
  - O foreground que estoura o tempo vai para background e o `-p` pode sair com 0 antes do comando terminar. Em `--bare` ele é interrompido.
  - Para o script delegar `codex exec` demorado, suba `BASH_DEFAULT_TIMEOUT_MS` (acima de 600000 substitui o padrão de 10 min em `-p`).
  - Comando em background tem 30 min por padrão e no máximo 2 h.
  - `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS` limita a espera por trabalho em background (10 min). `API_TIMEOUT_MS` limita a resposta da API (10 min).
  - Não há flag de timeout global. Use `timeout 900 claude -p ...` ou SIGTERM externo.
- **Cancelar:** SIGINT encerra o turno, e SIGTERM sai com 143 sem resultado e mata a árvore do Bash. `--max-turns` e `--max-budget-usd` são limites internos.
- **cwd:** não há `--cwd`. A sessão usa o cwd do processo.
  - Rode `cd "$dir" && claude -p ...` ou defina o cwd no spawn do seu script.
  - `--add-dir` só concede acesso, não muda o cwd.
  - `-w/--worktree [nome]` cria um worktree isolado em `<repo>/.claude/worktrees/<nome>`.
  - Isso é o que protege contra "mexi em arquivo com alterações alheias".
  - Se o cwd for apagado, a sessão continua e o shell falha.

### Codex

- `-C/--cd <dir>` define a raiz de trabalho. `--worktree` roda numa worktree gerenciada, mas não combina com `resume`, `review`, `--ephemeral` ou `--ignore-user-config`.
- Sem Git, exige `--skip-git-repo-check`.
- Timeout de exec ou de comando: não documentado. Use `timeout` externo.
- Cancelamento: sinais do SO (não documentado).
- Para o `resume`, `-C`, `--sandbox` e `--add-dir` vêm antes do subcomando.

### Cursor, Grok, Gemini e Antigravity

- **Cursor:** `--workspace <path>` (snippet). Timeout e cancelamento não encontrados.
- **Grok:**
  - `--cwd <PATH>` e `--max-turns <N>`.
  - `[toolset.bash] timeout_secs` (120 s), `max_timeout_secs` (36000 s) e `output_byte_limit` (20000 B). `GROK_MCP_STARTUP_TIMEOUT_SECS` (30).
- **Gemini:** não há flag de cwd, vale o do processo. `--include-directories` adiciona pastas.
  - `tools.shell.inactivityTimeout` (300 s sem saída).
  - Exit 53 no limite de turnos. Cancelamento não documentado.
- **Antigravity:** `--print-timeout` (padrão `0s`, sem limite). Não há flag de cwd, que aparece só no evento `init`. Relatos de usuários de travamento em headless (não confirmado nos docs oficiais).

## Resumo do que é incerto

- **Cursor/Grok:** docs do Cursor CLI inacessíveis. Os flags vêm de snippets. Não confirmei se o binário `agent`/`cursor-agent` se mantém após o rebrand. Faltam código de saída, seleção de agente, repasse de env, timeout e cwd.
- **Codex:** faltam código de saída documentado e seleção de agente no `exec`. O comportamento de `codex exec` aninhado só foi inferido. Não confirmei o padrão de `ignore_default_excludes`.
- **Claude:** os campos `is_error` e `subtype` no json vêm de conhecimento prévio. O doc não diz como o sandbox trata um `claude` aninhado.
- **Gemini CLI:** os docs não dizem se o shell tool herda o ambiente do pai. Só funciona com API key paga ou enterprise desde 2026-06-18.
- **Antigravity:** não confirmei o comportamento de `permissions.allow` em `-p`. Há relatos conflitantes em issues.

Nenhum arquivo do projeto foi criado ou alterado. Os testes de sandbox criaram e apagaram `w.txt` no scratchpad.
