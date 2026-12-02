---
title: Começar
description: O que é o Agentis e como montar o primeiro time de agentes em cinco passos.
section: Introdução
order: 1
---

O Agentis é um canvas para desenhar times de agentes de IA. Você cria agentes e skills, define quem delega para quem e usa o resultado no Claude Code, Cursor, Codex ou Claude Desktop pelo servidor MCP. Roda no navegador, em português do Brasil, e é gratuito.

App: [app.agentis.blackred.com.br/app](https://app.agentis.blackred.com.br/app). Para criar a conta, vá em [/cadastro](https://app.agentis.blackred.com.br/cadastro).

## Conceitos em um minuto

- **Workflow**: um time inteiro. Guarda agentes, skills, ligações e delegações. É salvo sozinho no servidor.
- **Agente**: quem executa. Tem nome, descrição, instruções em Markdown, cor, ícone e, se quiser, modelo e ferramentas permitidas.
- **Skill**: um conhecimento ou procedimento reutilizável, com instruções e arquivos de apoio.
- **Ligação agente → skill**: "este agente tem acesso a esta skill". Uma skill pode servir a vários agentes.
- **Delegação agente → agente**: "este agente aciona aquele". Um orquestrador chama sub-agentes, que podem chamar outros.
- **Papel derivado**: Orquestrador, Sub-agente ou Agente. Você não escolhe: vem das delegações.

Detalhes em [Conceitos](/docs/conceitos).

## Primeiro time em 5 passos

1. **Crie a conta.** Cadastre-se com e-mail e senha, Google ou GitHub e confirme o e-mail. Veja [Conta](/docs/conta).
2. **Crie um workflow.** No painel, clique em "Novo workflow" (ou `N`). Para ver um time pronto, use "Time de exemplo".
3. **Crie os agentes.** Aperte `A` para criar um agente e preencha, no painel da direita, nome, descrição (quando usar) e instruções.
4. **Monte a equipe.** Arraste do círculo da direita de um agente até outro: o primeiro vira Orquestrador e o segundo, Sub-agente. Soltar a linha no vazio cria um novo sub-agente já ligado.
5. **Dê skills aos agentes.** Aperte `S` para criar uma skill, preencha as instruções e arraste-a da biblioteca (à esquerda) até o card do agente.

O botão Problemas, na barra de cima, lista o que falta preencher. Nada impede o salvamento: dá para trabalhar em rascunho.

## Usar o time na IA

Conecte o MCP ([guia](/docs/mcp)), e cada workflow com pelo menos um agente aparece no Claude Code como skill `/agentis:<workflow>`. Você também pode pedir à IA para montar o time por conversa: ela cria agentes, skills e delegações, e o canvas aberto atualiza ao vivo.

## Próximos passos

- [Conceitos](/docs/conceitos): papéis, cadeia de delegação, ciclos.
- [Canvas](/docs/canvas): criar nós, atalhos, inspetor, validação.
- [Skills](/docs/skills): instruções, arquivos de apoio e biblioteca.
- [Conectar a IA pelo MCP](/docs/mcp).
