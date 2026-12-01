# Formato `.agent`

Arquivo JSON UTF-8 com a configuração inteira de um workspace. É o formato que o Agentis grava no disco do app e o que o usuário exporta e importa de volta.

## Envelope (versão 4)

```json
{
  "format": "agentis.agent",
  "version": 4,
  "savedAt": "2026-11-30T15:00:00.000Z",
  "app": { "name": "Agentis", "version": "0.1.0" },
  "workspace": {
    "id": "...",
    "name": "...",
    "description": "",
    "agents": [],
    "skills": [],
    "links": [],
    "delegations": [],
    "exportOptions": {
      "delegationMode": "central",
      "board": true,
      "maxDepth": 5,
      "sessionTimeoutMinutes": 15,
      "allowedCommands": [],
      "codexSandboxNetwork": false
    },
    "viewport": { "x": 0, "y": 0, "zoom": 1 },
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

- `JSON.stringify(envelope, null, 2)` com uma quebra de linha no final.
- As chaves seguem a ordem das interfaces de `packages/core/src/types.ts` (o objeto é montado de forma explícita em `serializeAgentFile`).
- Os arrays seguem a ordem de criação.
- O schema aceita rascunho (descrição e instruções vazias). Completude é tarefa do `validateWorkspace`.
- Chaves desconhecidas são descartadas na leitura. Ícone desconhecido vira `bot`.

- `delegations`: `{ id, fromAgentId, toAgentId, step?, createdAt }`, dirigido, entre `links` e `viewport`. `step` (inteiro de 1 a 20, opcional) é a etapa do sub-agente entre os irmãos do mesmo `fromAgentId`: a menor roda primeiro, a mesma etapa pode rodar junta; sem `step`, a chave não é gravada. O papel do agente (orquestrador, sub-agente) é derivado e não é gravado.

Schemas: `schemaV1.ts` a `schemaV3.ts` (congelados) e `schemaV4.ts` (atual), em zod, em `packages/core/src/agent-file`. Limites: `packages/core/src/limits.ts`.

## Leitura: `parseAgentFile(text, byteLength?, options?)`

Cada etapa para no primeiro erro, exceto o schema e a integridade, que juntam todos os erros.

1. `byteLength` acima de 20 MB: `arquivo-grande` (o conteúdo nem é lido).
2. JSON inválido: `json-invalido`.
3. Não é objeto ou `format` diferente de `agentis.agent`: `formato-desconhecido`.
4. Versão:
   - não é inteiro válido: `versao-invalida`;
   - maior que a atual: `versao-futura`;
   - menor que a atual: aplica `migrations[v]` de `v` até `atual - 1`; exceção vira `migracao-falhou`.
5. Schema (`agentFileV4.safeParse`): cada problema vira `campo-invalido` com o caminho legível.
6. Integridade (`checkIntegrity`): `id-duplicado` (inclui as delegações), `slug-duplicado`, `ligacao-orfa`, `ligacao-duplicada`, `delegacao-orfa`, `delegacao-duplicada`, `delegacao-propria`, `arquivo-duplicado`.
7. Sucesso: `{ ok: true, workspace, migratedFrom? }`.

Mensagens em português em `errorMessages.ts`. O diálogo de importação mostra até 20 erros e "e mais N" (`formatErrorsForDialog`).

## Política de versão e migração

- **Qualquer** mudança no schema sobe a versão, inclusive campo opcional novo. Assim um app antigo nunca abre um arquivo novo e perde o campo ao salvar.
- `migrations[n]` converte o envelope da versão `n` para a `n+1`; o `version` é atualizado pelo `migrateEnvelope`.
- A migração é pura, nunca descarta dado do usuário e preenche campos novos com o padrão.
- Cada versão mantém o próprio `schemaVn.ts` congelado; só a atual valida.
- Cada migração tem uma fixture `fixtures/vN-completo.agent` e um teste de que ela chega à versão atual sem perda (`migrations.test.ts` mostra o padrão com uma v0 fictícia).
- Arquivos do app com versão antiga são migrados ao abrir e regravados na versão atual no próximo autosave.

## Histórico de versões

| Versão | Mudança                                                                                                              | Migração                                                                                                                      |
| ------ | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1      | Primeira versão: agentes, skills e ligações                                                                          |                                                                                                                               |
| 2      | `workspace.delegations` (delegação agente → agente)                                                                  | `migrations[1]` acrescenta `delegations: []`; um `workspace` que não é objeto segue adiante e o schema acusa `campo-invalido` |
| 3      | `workspace.exportOptions` (modo de delegação, quadro, profundidade, tempo, comandos liberados, rede do Codex; RN-40) | `migrations[2]` acrescenta as opções padrão                                                                                   |
| 4      | `delegations[].step` opcional (etapa entre sub-agentes irmãos; RN-21)                                                | `migrations[3]` não muda nada: delegação sem `step` continua válida                                                           |

Fixtures: `v4-completo.agent` e `v4-minimo.agent` (versão atual, com etapas), `v3-completo.agent` (congelada; o teste prova que chega à v4 sem perda), `v1-completo.agent` e `v1-minimo.agent` (congeladas; o teste prova que migram para a v2 sem perda), `v2-completo.agent` (orquestrador, cadeia de 4 e ciclo de 2), `v2-minimo.agent`, `invalido-delegacao-orfa.agent`, `invalido-delegacao-propria.agent` e `invalido-delegacao-duplicada.agent`. O diálogo de importação avisa "Arquivo migrado da versão N para a 4".

## Para subir de versão

1. Congele `schemaV1.ts` e crie `schemaV2.ts`.
2. Escreva `migrations[1]` (v1 para v2).
3. Aumente `CURRENT_AGENT_FILE_VERSION` em `limits.ts` e aponte `parseAgentFile` e `serializeAgentFile` para o schema novo.
4. Guarde a fixture `v1-completo.agent`, crie `v2-completo.agent` e teste a cadeia.
5. Atualize este arquivo.
