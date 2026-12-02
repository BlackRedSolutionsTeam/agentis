# Schema do documento do workflow

O workflow é guardado no banco como um documento JSON (coluna `document`, JSONB, mais `documentVersion`) com a configuração inteira de um workspace. O usuário não baixa nem envia esse arquivo: o schema e as migrações servem para validar e atualizar os documentos que já estão no banco. O envelope se chama `agentis.agent` por herança do formato antigo; o código fica em `packages/core/src/agent-file`.

## Envelope (versão 5)

```json
{
  "format": "agentis.agent",
  "version": 5,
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
      "codexSandboxNetwork": false,
      "maxConcurrency": 3
    },
    "inputs": [
      { "name": "pr", "description": "Número do pull request.", "required": true, "example": "123" }
    ],
    "viewport": { "x": 0, "y": 0, "zoom": 1 },
    "createdAt": "...",
    "updatedAt": "..."
  }
}
```

- No banco vai só o objeto `workspace`; a versão fica em `documentVersion` (hoje 5, `CURRENT_AGENT_FILE_VERSION`).
- Os arrays seguem a ordem de criação.
- O schema aceita rascunho (descrição e instruções vazias). Completude é tarefa do `validateWorkspace`.
- Chaves desconhecidas são descartadas na leitura. Ícone desconhecido vira `bot`.

- `delegations`: `{ id, fromAgentId, toAgentId, step?, createdAt }`, dirigido, entre `links` e `viewport`. `step` (inteiro de 1 a 20, opcional) é a etapa do sub-agente entre os irmãos do mesmo `fromAgentId`: a menor roda primeiro, a mesma etapa pode rodar junta; sem `step`, a chave não é gravada. O papel do agente (orquestrador, sub-agente) é derivado e não é gravado.
- `exportOptions.maxConcurrency` (inteiro de 1 a 16, padrão 3, `EXPORT_OPTION_LIMITS.maxConcurrency`): quantos agentes da mesma etapa o orquestrador roda ao mesmo tempo na skill exportada (`/agentis:<nome>`).
- `inputs`: parâmetros da skill exportada, até 20, entre `exportOptions` e `viewport`. Cada um é `{ name, description, required, example }`: `name` casa `^[a-z][a-z0-9-]{0,39}$` e é único (sem diferenciar maiúsculas), `description` até 300 caracteres, `required` booleano, `example` até 200 caracteres (pode ser vazio). Grave por `setWorkflowInputs` ou pelo op `update_workflow` (`set.inputs` troca a lista inteira); erro `inputs-invalid`.

Schemas: `schemaV1.ts` a `schemaV4.ts` (congelados; o `schemaV3.ts` usa `exportOptionsSchema` sem `maxConcurrency`) e `schemaV5.ts` (atual), em zod, em `packages/core/src/agent-file`. Limites: `packages/core/src/limits.ts`.

## Leitura e validação

A API valida cada documento gravado e cada documento lido por `checkWorkspaceDocument` (`apps/api/src/workflows/documentCodec.ts`), que monta o envelope com a `documentVersion` da linha e chama `parseAgentFile(text, byteLength?, options?)`. O web faz o mesmo ao receber o documento (`features/workspace/remoteDocument.ts`). Cada etapa para no primeiro erro, exceto o schema e a integridade, que juntam todos os erros.

1. `byteLength` acima de 20 MB: `arquivo-grande` (o conteúdo nem é lido).
2. JSON inválido: `json-invalido`.
3. Não é objeto ou `format` diferente de `agentis.agent`: `formato-desconhecido`.
4. Versão:
   - não é inteiro válido: `versao-invalida`;
   - maior que a atual: `versao-futura`;
   - menor que a atual: aplica `migrations[v]` de `v` até `atual - 1`; exceção vira `migracao-falhou`.
5. Schema (`agentFileV5.safeParse`): cada problema vira `campo-invalido` com o caminho legível.
6. Integridade (`checkIntegrity`): `id-duplicado` (inclui as delegações), `slug-duplicado`, `ligacao-orfa`, `ligacao-duplicada`, `delegacao-orfa`, `delegacao-duplicada`, `delegacao-propria`, `arquivo-duplicado`.
7. Sucesso: `{ ok: true, workspace, migratedFrom? }`.

Documento fora do schema na gravação responde 422 `invalid_document`. Na leitura, documento de versão antiga é migrado e a resposta traz `migratedFrom` (`docs/api.md`). Mensagens em português em `errorMessages.ts`.

## Política de versão e migração

- **Qualquer** mudança no schema sobe a versão, inclusive campo opcional novo. Assim um app antigo nunca abre um arquivo novo e perde o campo ao salvar.
- `migrations[n]` converte o envelope da versão `n` para a `n+1`; o `version` é atualizado pelo `migrateEnvelope`.
- A migração é pura, nunca descarta dado do usuário e preenche campos novos com o padrão.
- Cada versão mantém o próprio `schemaVn.ts` congelado; só a atual valida.
- Cada migração tem uma fixture `fixtures/vN-completo.agent` e um teste de que ela chega à versão atual sem perda (`migrations.test.ts` mostra o padrão com uma v0 fictícia).
- Documentos com `documentVersion` antiga são migrados na leitura (`migratedFrom` informa a origem) e regravados na versão atual na próxima gravação.

## Histórico de versões

| Versão | Mudança                                                                                                                                                                         | Migração                                                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1      | Primeira versão: agentes, skills e ligações                                                                                                                                     |                                                                                                                               |
| 2      | `workspace.delegations` (delegação agente → agente)                                                                                                                             | `migrations[1]` acrescenta `delegations: []`; um `workspace` que não é objeto segue adiante e o schema acusa `campo-invalido` |
| 3      | `workspace.exportOptions` (modo de delegação, quadro, profundidade, tempo, comandos liberados, rede do Codex; hoje só a profundidade máxima tem uso, no aviso `delegation-cut`) | `migrations[2]` acrescenta as opções padrão                                                                                   |
| 4      | `delegations[].step` opcional (etapa entre sub-agentes irmãos; RN-21)                                                                                                           | `migrations[3]` não muda nada: delegação sem `step` continua válida                                                           |
| 5      | `workspace.inputs` (parâmetros da skill exportada) e `exportOptions.maxConcurrency` (agentes da mesma etapa ao mesmo tempo)                                                     | `migrations[4]` acrescenta `inputs: []` e `maxConcurrency: 3` sem mexer no resto                                              |

Fixtures (`packages/core/src/agent-file/fixtures`): `v5-completo.agent` e `v5-minimo.agent` (versão atual, com etapas, parâmetros e `maxConcurrency`), `v4-completo.agent` e `v4-minimo.agent` (congeladas; o teste prova que chegam à v5 sem perda), `v3-completo.agent` (congelada; o teste prova que chega à v4 sem perda), `v1-completo.agent` e `v1-minimo.agent` (congeladas; o teste prova que migram para a v2 sem perda), `v2-completo.agent` (orquestrador, cadeia de 4 e ciclo de 2), `v2-minimo.agent`, `invalido-delegacao-orfa.agent`, `invalido-delegacao-propria.agent` e `invalido-delegacao-duplicada.agent`.

## Para subir de versão

1. Congele `schemaV1.ts` e crie `schemaV2.ts`.
2. Escreva `migrations[1]` (v1 para v2).
3. Aumente `CURRENT_AGENT_FILE_VERSION` em `limits.ts` e aponte `parseAgentFile` para o schema novo.
4. Guarde a fixture `v1-completo.agent`, crie `v2-completo.agent` e teste a cadeia.
5. Atualize este arquivo.
