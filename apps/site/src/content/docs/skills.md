---
title: Skills
description: Instruções, arquivos de apoio e a biblioteca de skills que dá acesso aos agentes.
section: Usando o canvas
order: 4
---

Uma skill é um procedimento ou conhecimento que vários agentes podem usar: um checklist de revisão, um guia de estilo, um roteiro de teste.

## Criar e editar

Aperte `S` (ou use o `+` da biblioteca). A skill abre no inspetor com quatro abas: Geral, Instruções, Arquivos e Agentes.

- **Nome e slug**: o slug vira o nome do arquivo da skill (`skills/<slug>.md`).
- **Descrição**: diga quando usar a skill. É obrigatória.
- **Instruções**: Markdown, obrigatórias. Acima de 500 linhas aparece um aviso, porque a recomendação da especificação Agent Skills é manter a skill enxuta e mover o detalhe para arquivos de apoio.

## Arquivos de apoio

Cada skill aceita até 20 arquivos de texto (modelos, checklists, exemplos). Regras do caminho:

- Relativo, até 3 níveis (por exemplo `references/checklist.md`).
- Sem `..`, sem `/` no início, sem arquivos ocultos.
- Não pode chamar-se `SKILL.md` e é único na skill, sem diferenciar maiúsculas.
- Conteúdo em texto, até 200.000 caracteres por arquivo.

## Biblioteca de skills

A biblioteca fica à esquerda do canvas. Tem busca e três grupos:

| Grupo          | Critério                      |
| -------------- | ----------------------------- |
| Compartilhadas | Usadas por 3 agentes ou mais. |
| Específicas    | Usadas por 1 ou 2 agentes.    |
| Sem uso        | Nenhum agente usa.            |

Cada item mostra quantos agentes usam a skill, as cores deles e as pendências. Passar o mouse numa skill acende os agentes que a usam.

Ela recolhe num trilho estreito e lembra a escolha. Em telas abaixo de 1100 px começa recolhida.

### Dar acesso a um agente

- **Arrastar** a skill até o card do agente (ou até a aba Skills do inspetor). Os agentes sem a skill ganham um anel tracejado; se o agente já a tem, o app avisa "já tem acesso".
- **`+` do item**, com o agente selecionado, dá o acesso; o check tira.
- **`C`** liga uma skill ao agente selecionado.
- No card do agente, os chips mostram até 2 skills mais `+N`. Clicar no chip abre a skill; o `x` tira o acesso.

## Excluir

Skill sem ligações é excluída na hora, com "Desfazer" por 6 segundos. Com ligações, o app pede confirmação listando os agentes afetados. Desfazer restaura a skill e as ligações.

## Como a skill chega à IA

No [MCP](/docs/mcp), cada skill vira um arquivo (`skills/<slug>.md`) dentro da skill do workflow, e os arquivos de apoio ficam em `skills/<slug>/`. Cada agente carrega só as skills que estão ligadas a ele.
