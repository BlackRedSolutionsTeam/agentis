---
title: Limites
description: Os tetos do Agentis por workflow, por conta e por uso da API e do MCP.
section: Referência
order: 10
---

O Agentis é gratuito e não tem limite de produto. Os tetos abaixo são travas contra abuso e ninguém de uso normal chega perto.

## Por workflow

| Item                         | Limite |
| ---------------------------- | ------ |
| Agentes                      | 200    |
| Skills                       | 500    |
| Ligações (agente → skill)    | 2.000  |
| Delegações (agente → agente) | 1.000  |
| Documento do workflow        | 20 MB  |

## Por agente e skill

| Item                        | Limite                               |
| --------------------------- | ------------------------------------ |
| Nome                        | 80 caracteres                        |
| Slug                        | 64 caracteres                        |
| Descrição                   | 1.024 caracteres                     |
| Instruções                  | 100.000 caracteres                   |
| Modelo                      | 100 caracteres                       |
| Ferramentas por agente      | 50 (cada uma com até 100 caracteres) |
| Arquivos de apoio por skill | 20                                   |
| Caminho de arquivo          | 200 caracteres, até 3 níveis         |
| Conteúdo de um arquivo      | 200.000 caracteres                   |
| Etapa de delegação          | de 1 a 20                            |

Avisos (não bloqueiam): skill com mais de 500 linhas e agente com mais de 32 skills.

## Por conta

| Item                                | Limite                                 |
| ----------------------------------- | -------------------------------------- |
| Workflows ativos                    | 200                                    |
| Projetos ativos                     | 1.000                                  |
| Armazenamento (soma dos documentos) | 100 MB                                 |
| Tokens do MCP ativos                | 20                                     |
| Desfazer no editor                  | 100 passos                             |
| Janela para desfazer exclusão       | 8 segundos na tela, 1 hora no servidor |

## Delegação

A profundidade de referência da cadeia é 5 (ajustável de 2 a 10 no documento). Acima dela, só aparece um aviso.

## Uso da API

| Alvo                                   | Limite                                                    |
| -------------------------------------- | --------------------------------------------------------- |
| Login                                  | 5 por minuto por IP; falhas: 5 por 15 min por e-mail e IP |
| Cadastro                               | 3 por 10 minutos por IP                                   |
| Recuperar senha e reenviar verificação | 3 por hora por e-mail                                     |
| API logada em geral                    | 300 por minuto por usuário                                |
| Salvar workflow (`PUT`)                | 120 por minuto; acima de 1 MB, 30 por hora                |
| Criar token do MCP                     | 10 por hora                                               |
| Criar ou restaurar projeto             | 60 por hora                                               |
| Importar da Comunidade                 | 30 por hora                                               |
| MCP                                    | 120 por minuto por token e 300 por usuário                |

Quando passa do limite, a resposta é 429 com `Retry-After`.

## Limites do Claude Code para skills do MCP

Cada servidor lista até 100 skills (as 100 primeiras por data de criação), com até 100 KB por arquivo e 400 KB por skill. Veja [Conectar a IA](/docs/mcp#workflows-como-skills).
