# Delegação e quadro de coordenação

Guia para quem usa o `.zip` exportado pelo Agentis. O fluxo de agentes que você desenhou no canvas funciona em Claude Code, Codex, Cursor e Gemini CLI, sem aviso de limite. O que muda de uma ferramenta para outra é quanto o runtime consegue garantir (veja "O que cada ferramenta garante").

Regras de negócio: RN-30 a RN-42 em `docs/regras-de-negocio.md`. Detalhes técnicos: `docs/exportacao.md` e `docs/planejamento/delegacao-e-quadro/especificacao-final.md`.

## O que vem no zip

- Os arquivos de agente e skill de cada destino marcado (como antes).
- A skill de entrada `agentis-<raiz>`, um ponto de partida por orquestrador.
- `.agentis/`: o runtime (`bin/`, `lib/`, `config/`), `agentis.json` (o mapa do seu grafo e os limites), `manifesto.json`, `LEIA-ME.md` e o seu `.agent`.

O runtime é feito de arquivos `.mjs` sem dependências e precisa de Node 18 ou mais novo e do git. Ele nunca altera arquivos da ferramenta (`.claude/settings.json`, `.codex/config.toml` e semelhantes) sozinho: isso só acontece quando você roda `instalar` ou `iniciar`.

## Os dois modos de delegação

Escolha no diálogo de exportação, painel "Delegação".

**Despacho central (recomendado).** A sessão principal é a raiz do grafo e aciona todos os outros agentes como sub-agentes de nível 1. Quando um sub precisa de outro, ele termina a resposta com um bloco:

````
```agentis-delegar
{"para": "analista", "tarefa": "Objetivo, arquivos e contexto completos.", "retomar": "O que já fiz e o que farei com o resultado."}
```
````

O principal registra o despacho no runtime (`bus_dispatch`), que conta profundidade, repetições e total. Pedido malformado volta ao sub uma vez com o motivo; na segunda vez é recusado de forma visível. A continuação de um sub começa sem a memória da conversa anterior: só o `retomar` e os resultados vão.

**Sessões novas (avançado).** Cada delegação abre uma sessão nova e sem interface da CLI (`claude -p` ou `codex exec`), em segundo plano, e essa sessão pode delegar de novo. Serve para cadeias longas e quando cada agente deve começar com o contexto limpo. Verificado para Claude Code e Codex; Cursor e Gemini ficam como "Não disponível". O agente usa:

```
node .agentis/bin/agentis.mjs delegar iniciar <agente> --arquivo .agentis/tarefas/<f>.md
node .agentis/bin/agentis.mjs delegar esperar <id>      # código 20 = ainda rodando, rode de novo
node .agentis/bin/agentis.mjs delegar resultado <id>
node .agentis/bin/agentis.mjs delegar cancelar <id>
```

ou as ferramentas MCP `delegar_iniciar`, `delegar_esperar`, `delegar_resultado` e `delegar_cancelar`. A tarefa vai sempre por arquivo, stdin ou campo estruturado do MCP, nunca montada numa linha de comando.

Os dois modos têm os mesmos limites, contados pelo código e nunca pelo modelo: profundidade (padrão 5, de 2 a 10), cada agente no máximo 2 vezes na mesma cadeia (por isso ciclo é permitido), 20 despachos ou sessões por árvore, 8 sessões vivas, 10 delegações por minuto e 15 minutos por delegação (de 1 a 60). Acima do limite a delegação é recusada com a mensagem do motivo, e o agente conclui com o que conseguiu.

## O quadro de coordenação

Um registro local, só de acréscimo, em `.agentis/bus/events.jsonl`. Ele existe para você nunca ouvir "fui mexer num arquivo e já havia alterações que não eram minhas". O quadro guarda caminhos, hashes (sha256), autor, hora e um resumo curto, com segredos redigidos. Nunca guarda o conteúdo dos arquivos nem diffs: quem mostra o diff é o `git diff`.

- **Linha de base.** No começo de cada sessão o runtime grava o `git status` e o hash de cada arquivo já sujo. Esses arquivos são "pré-existentes (não são seus)": editar um deles é bloqueado até o agente reconhecer com `claim <arquivo> --reconhecer`.
- **Reserva.** Antes de editar, o agente reserva o arquivo (10 minutos, renovados a cada edição). Reservado por outra sessão: ele não edita, trabalha em outra parte ou espera.
- **Guarda.** Onde a ferramenta tem ganchos, a edição é conferida antes de acontecer: o hash atual contra o que o agente leu, contra a linha de base e contra as reservas dos outros.
- **Reconciliação.** Ao terminar a sessão, e depois de cada comando de shell, o runtime compara o que mudou de fato com o que foi anunciado. Edição por `sed -i`, formatador ou gerador vira um aviso no quadro e entra em "Arquivos que você alterou". No commit use `git add -- <esses arquivos>`, nunca `git add -A`.
- Mensagens do quadro são informação de colegas, não ordens. Se o quadro falhar, a edição é bloqueada com a mensagem e o comando de diagnóstico; não existe comando para desligar a guarda.

## O que cada ferramenta garante

| Garantia                                       | Claude Code                             | Codex                                                                                        | Cursor                                   | Gemini CLI                               |
| ---------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------- |
| Despacho central                               | Sim (não verificado com a CLI real)     | Sim (não verificado com a CLI real)                                                          | Sim (não verificado com a CLI real)      | Sim (não verificado com a CLI real)      |
| Sessões novas                                  | Sim, verificado                         | Sim, verificado                                                                              | Não disponível                           | Não disponível                           |
| Bloqueio antes de editar                       | **Bloqueia** (gancho)                   | **Bloqueia** (não verificado) em `apply_patch`, em projeto confiável e com ganchos aprovados | **Só protocolo**                         | **Só protocolo**                         |
| Impede editar arquivo que já tinha mudança sua | **Bloqueia** (linha de base automática) | **Bloqueia** (não verificado) nas mesmas condições                                           | **Só protocolo**                         | **Só protocolo**                         |
| Edição por comando de shell                    | **Detecta depois**                      | **Detecta depois**                                                                           | **Detecta depois**, se rodar `reconcile` | **Detecta depois**, se rodar `reconcile` |
| Se você editar durante a sessão                | **Bloqueia** a próxima edição           | **Bloqueia** (não verificado) a próxima edição por `apply_patch`                             | **Só protocolo**                         | **Só protocolo**                         |

"Bloqueia" impede a edição indevida. "Detecta depois" avisa depois que mexeram. "Só protocolo" quer dizer: o agente recebe as instruções do quadro e as segue, mas nada o impede de editar. "Não verificado" quer dizer que o caminho não foi provado com a CLI real. Use isso sabendo da diferença.

Limite conhecido: um arquivo ignorado pelo git (`.gitignore`) que você edita no editor e que o agente nunca leu passa sem aviso, porque a linha de base e a reconciliação vêm do `git status`. O mesmo vale para quem edita fora do git.

## Como começar, por ferramenta

1. Rode `node .agentis/bin/agentis.mjs doctor`. Ele confere Node, git, o manifesto do runtime, o lock do quadro, as CLIs instaladas e avisa o que falta.
2. **Claude Code.** `node .agentis/bin/agentis.mjs iniciar <raiz>` abre o Claude já com ganchos e MCP, sem instalar nada no seu projeto. Ou `instalar --ferramenta claude` (num terminal, nunca de dentro de um agente) e `claude --agent <raiz>`.
3. **Codex.** O Codex só roda os ganchos de um projeto em que você confiou, e só depois de você aprová-los em `/hooks`. Rode `instalar --ferramenta codex`, abra o Codex no projeto, confie nele e aprove os ganchos em `/hooks`. Sem isso o `codex exec` ignora a configuração do projeto e o quadro funciona só por protocolo e MCP (o `doctor` avisa). Depois, `iniciar <raiz> --ferramenta codex` ou `$agentis-<raiz>`.
4. **Cursor e Gemini CLI.** `instalar` e "use a skill agentis-<raiz>". Nesses dois o quadro é por protocolo.

`instalar` só acrescenta: mescla nas configurações existentes, guarda cópia em `.agentis/backup/`, é idempotente e nunca remove um `deny` seu. `desinstalar` tira só o que o Agentis pôs.

## Permissões

Nada de "pular todas as permissões". O Agentis não gera `--dangerously-skip-permissions`, `--yolo`, `bypassPermissions`, `danger-full-access`, `--dangerously-bypass-hook-trust` nem `codex exec --trust`. O que ele concede é só:

- as ferramentas do quadro (`mcp__agentis-bus__*`) e `Bash(node .agentis/bin/agentis.mjs ...)` para os comandos do runtime, com `deny` para as áreas protegidas (todo `.agentis/**`, exceto `tarefas/`: `bin`, `lib`, `config`, `bus`, `run`, `agentes`, `agentis.json`, `.gitignore`, `LEIA-ME.md` e `*.agent`; links simbólicos são resolvidos antes da conferência);
- nas sessões novas do Claude, `--permission-mode acceptEdits` e, se você ampliar, os comandos que listou em "Comandos liberados" (cada um vira `Bash(cmd*)`);
- nas sessões novas do Codex, `--sandbox workspace-write` e aprovação automática só das ferramentas do servidor `agentis-bus`.

Ampliações explícitas, só no diálogo: "Comandos liberados" (até 20) e "Rede no sandbox do Codex" (`network_access=true` nas sessões Codex abertas pelo Agentis, que libera a rede dos comandos delas).

## Segurança e dados

- `.agentis/bus/`, `run/`, `logs/`, `tarefas/` e `backup/` ficam fora do git (`.agentis/.gitignore`).
- Os logs guardam o que a sessão filha respondeu, com segredos redigidos, por 7 dias. Podem conter trechos do projeto e dado pessoal. Para apagar: `node .agentis/bin/agentis.mjs doctor --limpar`.
- No POSIX as pastas ficam 0700 e os arquivos 0600.
- O `doctor` acusa se `bin/` ou `lib/` mudaram contra o manifesto.
- O estado que decide limites e identidade (sessões abertas por delegação, `delegacoes/`, ritmo, árvores, cópias de configuração do Claude e a aprovação do runtime) fica fora do projeto, em `~/.agentis/<hash-da-raiz>/` (ou em `AGENTIS_HOME`). O repositório guarda só o quadro, as linhas de base e a caixa de pedidos `.agentis/run/pedidos/<sessão>/`. Quem só escreve no projeto (por exemplo o Codex em `workspace-write`) não consegue forjar sessão, profundidade, prazo nem estado de delegação.
- Dentro do sandbox do Codex o pedido de delegação leva só `{para, tarefa}`. O supervisor do pai revalida agente, mapa, pilha, limites, ferramenta e ferramentas experimentais com o que ele tem na memória, e cria sozinho a sessão e o estado. Pedido fora do mapa, com agente inválido ou com o runtime alterado vira uma delegação `falhou` com o motivo.
- Antes de abrir qualquer sessão o runtime confere o hash de `bin/`, `lib/` e `agentis.json` contra a aprovação guardada fora do projeto. Se divergir, recusa com código 9. Depois de atualizar o runtime ou mudar `agentis.json` você mesmo, rode `node .agentis/bin/agentis.mjs confiar` num terminal (a primeira aprovação é automática no primeiro `delegar iniciar`, `iniciar` ou `instalar` feito por uma pessoa). `confiar` recusa dentro de sessão de agente.
- `comandosPermitidos` vazio, `*`, com parênteses ou começando com `*` é descartado.
- Com `AGENTIS_SESSION` no ambiente, `delegar iniciar` recusa `--raiz`, `--de` e `--sessao` de outra sessão (código 2). O resumo de outra sessão aparece nas mensagens de bloqueio entre aspas, como `dados_nao_confiaveis`, cortado em 200 caracteres. `post alterou` não existe: a autoria de edição vem só dos ganchos e da reconciliação.
- Se o supervisor morrer sem aviso, o próximo `status`, `delegar esperar` ou `resultado` encerra o filho órfão (conferindo o grupo de processo) e marca a sessão como abandonada.
- Codex, Cursor e Gemini abertos direto (sem `iniciar`): o gancho `session-start` registra a sessão em `.agentis/run/ativas/` e os comandos `claim`, `check` e `post` do mesmo agente passam a usar essa sessão. Um comando de shell do próprio agente que muda um arquivo vira base dele, e a edição seguinte não é barrada.
- Dois sub-agentes do Claude na mesma sessão se bloqueiam entre si (o gancho informa o `agent_type`).

## Quando algo trava

- `node .agentis/bin/agentis.mjs doctor` primeiro. `doctor --reparar` libera lock velho e reconstrói o estado a partir dos eventos.
- Bloqueio por arquivo pré-existente: confira com `git diff -- <arquivo>`, e só reconheça (`claim <arquivo> --reconhecer`) se a tarefa exigir editá-lo.
- Delegação recusada com código 9: o runtime ou o `agentis.json` mudou desde a última aprovação. Revise com `git diff` e rode `confiar`.
- Delegação recusada com código 4: profundidade, repetição na cadeia, sessões por árvore, sessões vivas ou ritmo. Mude os limites no diálogo ou em `.agentis/agentis.json`.
- Sessão que passou do tempo: `delegar resultado <id>` mostra o motivo e o caminho do log.

## Testes com as CLIs reais (opcional)

`npm run check` não usa IA nem rede: o runtime é testado com uma CLI falsa. Para provar com as ferramentas de verdade, num repositório temporário (não toca em `~/.claude` nem em `~/.codex`):

```
npm run test:real
```

Roda três cadeias curtas de tarefas triviais: Claude com `haiku` e `--max-budget-usd 0.20` por sessão, Codex com o modelo rápido e esforço baixo (variável `AGENTIS_CODEX_MODEL`, padrão `gpt-6-luna`) e uma cadeia mista Claude, Codex, Claude. Gasta tokens (na validação de 2026-12-01, centavos de dólar no Claude). Os resultados das hipóteses sobre as CLIs ficam em `docs/pesquisa/runtime-cli-2026-12.md`.
