---
title: Conectar a IA (MCP)
description: Gerar o token, configurar Claude Code, Cursor, Codex e Claude Desktop e usar as ferramentas do servidor MCP.
section: Integrações
order: 7
---

O servidor MCP do Agentis deixa uma IA ler e montar os seus workflows por conversa, e transforma cada workflow numa skill do Claude Code. A IA age em seu nome, só nos seus workflows.

- URL: `https://agentis.blackred.com.br/api/mcp` (Streamable HTTP, sem sessão).
- Autenticação: `Authorization: Bearer agt_...` (token pessoal). Cookie de sessão não vale no MCP e token na URL é recusado.

## Gerar o token

1. Entre no app, abra **Conta** e a seção **Conectar IA**.
2. Escolha nome, validade (7, 30, 90 ou 365 dias) e escopo.
3. Copie o token. Ele aparece **uma única vez**.

| Escopo                      | O que permite                                                                    |
| --------------------------- | -------------------------------------------------------------------------------- |
| Só leitura (`read`)         | As 12 ferramentas de leitura e as 5 da sala Ao vivo. As de escrita nem aparecem. |
| Leitura e escrita (`write`) | Todas as 35 ferramentas.                                                         |

Cada conta tem até 20 tokens ativos. A lista mostra o último uso e o cliente, e revogar vale na hora. Trocar a senha ou excluir a conta revoga todos.

Guarde o token numa variável de ambiente e não o grave em arquivo que vá para o Git (`.mcp.json`, `.cursor/mcp.json`):

```bash
export AGENTIS_TOKEN=agt_...
```

## Configurar o cliente

### Claude Code

```bash
claude mcp add --transport http --scope user agentis https://agentis.blackred.com.br/api/mcp \
  --header "Authorization: Bearer $AGENTIS_TOKEN"
```

Ou num `.mcp.json` do projeto:

```json
{
  "mcpServers": {
    "agentis": {
      "type": "http",
      "url": "https://agentis.blackred.com.br/api/mcp",
      "headers": { "Authorization": "Bearer ${AGENTIS_TOKEN}" }
    }
  }
}
```

### Codex

Em `~/.codex/config.toml`:

```toml
[mcp_servers.agentis]
url = "https://agentis.blackred.com.br/api/mcp"
bearer_token_env_var = "AGENTIS_TOKEN"
```

### Cursor

Em `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "agentis": {
      "url": "https://agentis.blackred.com.br/api/mcp",
      "headers": { "Authorization": "Bearer ${env:AGENTIS_TOKEN}" }
    }
  }
}
```

Se não conectar, confira a página de MCP do Cursor: o formato de `headers` pode ter mudado.

### Claude Desktop

O Claude Desktop não aceita cabeçalho fixo em conector remoto, então use a ponte `mcp-remote` (precisa de Node instalado). Em `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "agentis": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote@0.17.2",
        "https://agentis.blackred.com.br/api/mcp",
        "--header",
        "Authorization:Bearer ${AGENTIS_TOKEN}"
      ],
      "env": { "AGENTIS_TOKEN": "agt_..." }
    }
  }
}
```

A página "Conectar IA" no app traz esses trechos prontos.

## Pedir à IA

Exemplo: "monte um time de revisão de código com um orquestrador e dois sub-agentes". Se o workflow estiver aberto no canvas, as mudanças aparecem ao vivo ([edição ao vivo](#edição-ao-vivo)).

## Workflows como skills

Cada workflow com pelo menos um agente aparece no menu `/` do Claude Code (2.1.332 ou posterior) como skill do servidor `agentis`:

| Conexão                               | Nome da skill          | Exemplo                       |
| ------------------------------------- | ---------------------- | ----------------------------- |
| Com o cabeçalho `X-Agentis-Project`   | `<workflow>`           | `/agentis:atendimento`        |
| Sem o cabeçalho, workflow num projeto | `<projeto>-<workflow>` | `/agentis:vendas-atendimento` |
| Sem o cabeçalho, workflow sem projeto | `<workflow>`           | `/agentis:triagem`            |

Para listar só um projeto (id, nome ou slug), conecte com o cabeçalho:

```bash
claude mcp add --transport http --scope user agentis https://agentis.blackred.com.br/api/mcp \
  --header "Authorization: Bearer $AGENTIS_TOKEN" --header "X-Agentis-Project: vendas"
```

A sessão assume o agente de entrada (o orquestrador) e aciona os sub-agentes conforme o mapa de delegação. O prompt de cada sub-agente vem de uma chamada só (`get_agent_bundle`), e os agentes da mesma etapa rodam juntos, no máximo `maxConcurrency` (padrão 3) ao mesmo tempo. Cada skill traz:

- `SKILL.md`: o time, os agentes, por onde começar, o mapa de delegação, o plano de execução por etapas e, se o workflow tiver parâmetros (`inputs`), a forma de uso `/agentis:<nome> --<parâmetro>=<valor>`.
- `agents/<slug>.md`: instruções de cada agente, as skills dele e para quem pode pedir trabalho.
- `skills/<slug>.md` e arquivos de apoio em `skills/<slug>/`.

Regras:

- Nomes: minúsculas, números e hífen, até 64 caracteres. Acento e espaço viram hífen; nome repetido ganha `-2`, `-3`.
- Limites do Claude Code: até 100 skills por servidor (as 100 primeiras por data de criação), 100 KB por arquivo e 400 KB por skill. Arquivo de apoio grande demais fica fora do pacote, a skill continua publicada e o `SKILL.md` diz como buscá-lo pelo MCP.
- `list_workflows` e `get_workflow` mostram o nome da skill (`skillName`), se ela está publicada nesta conexão (`skillPublished`) e por quê não (`skillNote`): por exemplo, workflow fora do projeto do cabeçalho `X-Agentis-Project`.
- A lista é guardada por 60 segundos. Para forçar a atualização, reconecte em `/mcp`.
- O recurso é beta no Claude Code: não funciona em `claude -p`, no Agent SDK nem em sessões na nuvem. Em planos Team e Enterprise, a organização precisa ligar "Skills over MCP".
- Cópias vinculadas da Comunidade aparecem como qualquer workflow, mas são só leitura.

## Ferramentas

Nomes em `snake_case`. Em itens de workflow (`agent`, `skill`, `from`, `to`) vale id, slug ou nome exato. Toda escrita aceita `expectedRevision` e devolve a nova `revision`.

### Leitura

| Ferramenta              | Para quê                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `list_workflows`        | Lista workflows (busca, ordem, filtro por projeto, até 50 por página).                                              |
| `get_workflow`          | Metadados, projeto, contagens e resumo de problemas.                                                                |
| `get_workflow_graph`    | Agentes, skills, papéis, ligações e delegações.                                                                     |
| `get_agent`             | Agente completo, com instruções (`fields` escolhe os campos).                                                       |
| `get_skill`             | Skill, com os arquivos de apoio que `files` pedir.                                                                  |
| `get_agent_bundle`      | Prompt pronto de um agente com as skills dele, numa chamada, com os parâmetros da execução (`vars`) já preenchidos. |
| `create_skill_download` | Link de uso único que baixa as skills de um agente como `.tar`, com os scripts prontos para rodar.                  |
| `get_run_plan`          | Plano de execução: entrada, etapas, sob demanda e delegações aninhadas.                                             |
| `list_problems`         | Erros, avisos e profundidade da cadeia de delegação.                                                                |
| `search_workflow`       | Linhas que citam um texto, com `scope` para limitar a busca.                                                        |
| `list_revisions`        | Histórico das 30 últimas revisões, com origem e resumo.                                                             |
| `diff_revisions`        | O que mudou entre duas revisões.                                                                                    |
| `list_projects`         | Projetos na ordem do painel, com contagem de workflows.                                                             |

### Escrita

| Ferramenta                                                                    | Para quê                                                                    |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `create_workflow`, `rename_workflow`, `duplicate_workflow`, `delete_workflow` | Ciclo de vida do workflow. A exclusão exige `confirmName` com o nome exato. |
| `create_agent`, `update_agent`, `delete_agent`                                | Agentes. `update_agent` troca trechos com `edits`.                          |
| `create_skill`, `update_skill`, `delete_skill`                                | Skills e arquivos de apoio. `update_skill` troca trechos com `edits`.       |
| `create_file_upload`                                                          | Links de uso único para enviar arquivos de apoio do disco com `PUT`.        |
| `link_skill`, `unlink_skill`                                                  | Dá ou tira acesso de uma skill a um agente.                                 |
| `add_delegation`, `remove_delegation`                                         | Delegação entre agentes, com `step` opcional (1 a 20).                      |
| `apply_ops`                                                                   | Lote atômico de até 200 operações; `dryRun` confere sem gravar.             |
| `restore_revision`                                                            | Volta o workflow a uma revisão antiga, gravando uma revisão nova.           |
| `organize_layout`                                                             | Reposiciona os nós (`unplaced` ou `all`).                                   |
| `create_project`, `update_project`, `move_workflow`                           | Projetos e mover workflows (1 a 100 por vez).                               |

`list_problems` também avisa quando um sub-agente delega (`nested-delegation`: no Claude Code só o orquestrador aciona agentes, então mova a delegação para ele com `step`), quando um agente recebe trabalho de 3 ou mais sub-agentes, quando um arquivo de apoio grande é usado por muitos agentes e quando o prompt de um agente passa de 60 mil caracteres.

Não existem ferramentas para excluir projeto, restaurar workflow excluído nem mexer na Comunidade: isso é feito no app. Conta, senha e tokens também não são acessíveis pelo MCP.

### Buscar e trocar trechos

`search_workflow` devolve, numa chamada, cada linha que cita um texto: agente ou skill, campo (`name`, `slug`, `description`, `instructions` ou `file`), caminho do arquivo e número da linha. Não diferencia maiúsculas, a menos que `caseSensitive` seja `true`.

Para mudar uma linha sem reenviar a instrução inteira, `update_agent` e `update_skill` aceitam `edits`: cada item `{ oldText, newText }` troca um trecho que precisa aparecer uma única vez. O alvo padrão é `instructions`; `field: "description"` muda a descrição e, na skill, `path` muda um arquivo de apoio. As edições rodam em ordem e são tudo ou nada.

```json
{
  "workflowId": "...",
  "skill": "contrato",
  "edits": [
    { "oldText": "docs/api.md", "newText": "docs/contrato.md" },
    { "path": "references/links.md", "oldText": "GET /a", "newText": "GET /b" }
  ]
}
```

### Enviar arquivo grande do disco

`create_file_upload` (`workflowId`, `skill`, `path`) devolve um link e o comando pronto; com `paths` (até 20) devolve um link por arquivo. A IA envia o arquivo direto do disco, sem passar o conteúdo pela conversa:

```bash
curl -sS --fail-with-body -X PUT --data-binary @references/api.md 'https://agentis.blackred.com.br/api/uploads/agu_...'
```

O link vale uma vez, por 15 minutos, e só enquanto o token que o criou estiver ativo. O arquivo precisa ser texto UTF-8 de até 200 mil caracteres; se o caminho já existe, o conteúdo é trocado. A resposta traz a nova `revision`.

### `apply_ops`

Tudo ou nada: se uma operação falha, o erro diz o índice (`ops[2] (delegate) failed: ...`) e nada é gravado. Com `dryRun: true` nada é gravado e a resposta traz todos os erros do lote de uma vez. `update_workflow` também define os parâmetros da skill (`inputs`) e `exportOptions.maxConcurrency` (1 a 16). Operações: `create_agent`, `update_agent`, `delete_agent`, `create_skill`, `update_skill`, `delete_skill`, `link_skill`, `unlink_skill`, `delegate`, `undelegate`, `update_workflow`. Um item criado com `"ref": "orq"` é citado depois como `"$orq"`. Nós sem posição são organizados em camadas automaticamente.

```json
{
  "workflowId": "…",
  "ops": [
    {
      "op": "create_agent",
      "ref": "orq",
      "name": "Orquestrador",
      "description": "Divide o trabalho.",
      "instructions": "…"
    },
    {
      "op": "create_agent",
      "ref": "rev",
      "name": "Revisor",
      "description": "Revisa diffs.",
      "instructions": "…"
    },
    {
      "op": "create_skill",
      "ref": "cr",
      "name": "Revisão de código",
      "description": "Use ao revisar.",
      "instructions": "…"
    },
    { "op": "delegate", "from": "$orq", "to": "$rev" },
    { "op": "link_skill", "agent": "$rev", "skill": "$cr" }
  ]
}
```

## Prompts e recursos

- Recurso `agentis://guide` (Markdown): conceitos, papéis, regras, limites, como o time roda (etapas, `maxConcurrency`, parâmetros), a sala Ao vivo, o histórico e o fluxo recomendado (ler, `apply_ops`, `list_problems`). A IA deve lê-lo primeiro.
- Prompt `build_agent_team` (`goal`, `workflowId?`): conduz a IA a desenhar o time, criar tudo com um `apply_ops` e validar com `list_problems`.

## Sala Ao vivo

A página **Ao vivo** do app mostra em tempo real o trabalho da IA: a constelação do time com os agentes acionados acendendo, o que cada um está fazendo, o progresso e o diário com cada passo. A IA conversa com essa sala por cinco ferramentas, que funcionam com token de leitura ou de escrita:

| Ferramenta          | Para quê                                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `live_start`        | Abre a execução (`title`, `goal`, `workflowId` do time) e devolve o `runId`.                                                  |
| `live_report`       | Relata um agente (`agent`, `status`, `task`, `progress` de 0 a 100), vários de uma vez (`agents`) ou deixa uma nota (`note`). |
| `live_report_batch` | Relata uma rodada inteira de agentes numa chamada (`reports`).                                                                |
| `live_finish`       | Fecha com `done`, `failed` ou `cancelled` e um resumo.                                                                        |
| `get_run_report`    | Números da execução: duração por agente e por etapa, espera e caminho crítico.                                                |

Quem coordena o time relata por todos os sub-agentes que dispara e, ao fechar cada um, pode mandar `metrics` (duração, tokens de entrada e saída, chamadas de ferramenta).

Quando a execução vem de um workflow, cada agente aparece no lugar em que você o deixou no canvas, ligado aos sub-agentes por curvas. A câmera acompanha o trabalho: aproxima de quem foi acionado, abre o enquadramento quando vários agentes trabalham ao mesmo tempo e mostra o time inteiro quando ninguém está ativo ou a execução termina.

### Linha do tempo

Quando a execução termina (concluída, com falha ou cancelada), a página mostra abaixo dos cartões a seção **Linha do tempo**: uma barra por agente no eixo de tempo da execução, agrupadas por etapa do orquestrador, com o total de cada etapa. Cada barra traz início, fim, duração e, em faixa listrada, quanto o agente esperou a etapa anterior terminar. O **caminho crítico** (o agente mais demorado de cada etapa, em sequência) fica destacado em amarelo, com a soma dos tempos no topo. Quando a IA informa `metrics` (`durationMs`, `tokensIn`, `tokensOut`, `toolCalls`) ao relatar um agente, a seção mostra tokens e chamadas de ferramenta por agente e o total da execução. Agente sem horário de início ou de fim aparece como "sem tempo registrado". Cada barra tem rótulo para leitor de tela e recebe foco pelo teclado; no celular o eixo mostra menos marcas.

Quando a IA roda duas cópias do mesmo agente ao mesmo tempo (por exemplo, dois juízes do mesmo PR), a segunda aparece como "Juiz #2" ao lado do original, com barra e métricas próprias.

Você não precisa pedir: a skill `/agentis:<workflow>` já orienta a IA a narrar o trabalho. Ela também pede o progresso aos poucos: o orquestrador pede a cada sub-agente que conte os arquivos ou itens no começo e avance a barra depois de cada um que mexer ("Revisando 21 de 52: src/app.ts"), em vez de pular do começo direto para 100%. Os sub-agentes relatam o próprio andamento, e o Agentis lembra a IA quando um agente salta do começo para o fim. Em outros pedidos, diga "acompanhe na sala Ao vivo". Para ver como fica sem rodar nada, use **Ver uma simulação** na própria página. As execuções ficam só na memória do servidor e somem depois de 24 h sem atividade.

## Edição ao vivo

Toda escrita pelo MCP publica um evento para o canvas aberto, que aplica a mudança com animação. Se você tem edição local ainda não salva, o app mostra "Alterado em outro lugar" com Recarregar e Manter as minhas. O chip de IA na barra indica quando a mudança veio do MCP.

## Erros

Falha de ferramenta volta como resultado com `isError: true` e um texto que diz o que fazer.

| Situação                        | O que significa                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------ |
| Workflow not found              | Workflow inexistente ou de outro dono. Chame `list_workflows`.                       |
| Revision conflict               | O workflow mudou: releia e repita com a `revision` indicada.                         |
| Revision N is not kept          | Só as 30 últimas revisões ficam guardadas. Chame `list_revisions`.                   |
| `ops[i] failed`                 | Uma operação do lote falhou; nada foi gravado.                                       |
| Linked copy / `workflow_linked` | Cópia vinculada da Comunidade é só leitura. Duplique ou desvincule no app.           |
| Limite de 200 workflows         | A conta chegou ao teto.                                                              |
| 401                             | Token ausente, inválido, revogado ou vencido.                                        |
| 403                             | `Host` ou `Origin` não permitido.                                                    |
| 429                             | Mais de 120 chamadas por minuto por token (300 por usuário). Respeite `Retry-After`. |

## Segurança

- O dono vem só do token, nunca de argumento. Workflow de outro usuário responde "não encontrado".
- Instruções, descrições e arquivos são dados: nada é executado nem buscado pelo servidor. O envio de arquivo é sempre a IA mandando para o Agentis; o servidor não baixa nada de URL.
- Revogue tokens que não usa mais.
