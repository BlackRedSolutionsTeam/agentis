---
title: Perguntas frequentes
description: Respostas rápidas sobre conta, salvamento, MCP, comunidade e limites.
section: Referência
order: 11
---

## O Agentis é pago?

Não. É gratuito e não tem limite de produto, só travas contra abuso ([Limites](/docs/limites)).

## Preciso instalar algo?

Para usar o canvas, não: roda no navegador. Para conectar o MCP você usa o cliente de IA que já tem (Claude Code, Cursor, Codex ou Claude Desktop). No Claude Desktop é preciso ter Node, por causa da ponte `mcp-remote`.

## Não consigo entrar logo depois de me cadastrar.

O e-mail precisa estar verificado. Procure o e-mail de verificação (vale 1 hora) e peça outro pela tela de login, se necessário.

## Meu trabalho foi salvo?

O salvamento é automático. Olhe o chip na barra: "Salvo na nuvem" significa que está gravado. "Erro" ou "Offline" indicam que há mudança pendente; ela é reenviada quando a conexão volta.

## Apareceu "Alterado em outro lugar". O que faço?

Outra aba, ou a IA pelo MCP, mudou o workflow. Escolha **Recarregar** para ver a versão nova ou **Manter as minhas** para continuar com a sua edição.

## Excluí um workflow sem querer.

Use "Desfazer" no aviso (8 segundos). Depois disso, o servidor ainda o guarda por 1 hora, mas a restauração só é possível pela API (`POST /api/workflows/:id/restore`).

## O workflow não aparece como `/agentis:<nome>` no Claude Code.

- Ele precisa ter pelo menos um agente.
- Use o Claude Code 2.1.332 ou posterior e confirme a conexão em `/mcp`.
- A lista é guardada por 60 segundos: reconecte em `/mcp`.
- Com mais de 100 workflows, use o cabeçalho `X-Agentis-Project` para ver um projeto por vez.
- O recurso não funciona em `claude -p`, no Agent SDK nem em sessões na nuvem.

Veja [Conectar a IA](/docs/mcp#workflows-como-skills).

## O token do MCP foi recusado (401).

O token pode estar vencido, revogado ou digitado errado, ou o cabeçalho não é `Authorization: Bearer agt_...`. Trocar a senha revoga todos os tokens. Crie um novo em Conta, "Conectar IA".

## A IA diz que o workflow é só leitura.

Ou o token tem escopo "só leitura", ou o workflow é uma cópia vinculada da Comunidade. No segundo caso, use "Desvincular para editar" ou duplique.

## Posso exportar o workflow para um arquivo?

Não há exportação de arquivo. O caminho é usar o workflow como skill pelo [MCP](/docs/mcp).

## Quem vê meus workflows?

Só você, a menos que você o compartilhe na [Comunidade](/docs/comunidade). Nesse caso, qualquer pessoa com conta vê tudo dele (instruções, skills e arquivos). Não coloque segredos.

## Mais de um agente pode editar os mesmos arquivos ao mesmo tempo?

Agentes que editam arquivos devem rodar em série. Para o Agentis, edita arquivos quem tem `Edit`, `MultiEdit` ou `NotebookEdit` nas ferramentas; agente sem lista de ferramentas, só com `Bash` ou só com `Write` (que grava o próprio arquivo de saída) roda em paralelo com os da mesma etapa. A skill gerada pelo MCP já orienta isso no mapa de delegação. Use as etapas de delegação para definir a ordem.

## Como apago a conta?

Em Conta, "Zona de perigo", em dois passos (senha e link por e-mail). Apaga workflows, tokens e sessões. Veja [Conta](/docs/conta).
