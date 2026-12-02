---
title: Canvas
description: Criar agentes, delegar, usar o inspetor, atalhos de teclado, organizar o layout e ler os problemas.
section: Usando o canvas
order: 3
---

O canvas mostra os agentes como nós e as delegações como linhas. As skills ficam na biblioteca à esquerda e aparecem como chips no card do agente ([Skills](/docs/skills)).

## Criar agentes

- Tecla `A`, ou "Criar agente" na dock (barra flutuante embaixo). O nó nasce no centro da área visível e o foco vai para o nome.
- Arrastar do círculo da direita de um agente até outro cria uma delegação.
- **Soltar a linha no vazio** abre um menu no ponto onde você soltou:

| Soltou a partir de   | Opções                          |
| -------------------- | ------------------------------- |
| Saída de um agente   | "Novo sub-agente", "Nova skill" |
| Entrada de um agente | "Novo orquestrador"             |

O nó nasce ali, já ligado, e fica selecionado. `Esc` ou clicar fora cancela. A aba "Equipe" do inspetor tem o botão "Novo sub-agente", que faz o mesmo sem arrastar.

## Inspetor

Clicar num nó abre o inspetor, à direita. Um agente tem cinco abas:

| Aba        | Para quê                                                         |
| ---------- | ---------------------------------------------------------------- |
| Geral      | Nome, slug, descrição, cor e ícone.                              |
| Instruções | Editor Markdown com modos Editar, Dividir e Prévia.              |
| Equipe     | Para quem delega, quem o aciona e a ordem dos sub-agentes.       |
| Skills     | Skills ligadas ao agente; aceita soltar uma skill da biblioteca. |
| Avançado   | Modelo e ferramentas permitidas.                                 |

## Atalhos de teclado

`?` ou `⌘/` abre a lista dentro do app. No Windows e no Linux, use `Ctrl` no lugar de `⌘`.

| Atalho              | Ação                              |
| ------------------- | --------------------------------- |
| `⌘S`                | Salvar agora                      |
| `⌘Z` / `⇧⌘Z`        | Desfazer e refazer                |
| `⌘\`                | Mostrar ou ocultar o painel       |
| `⌘/` ou `?`         | Folha de atalhos                  |
| `Esc`               | Fecha a camada mais alta          |
| `A`                 | Criar agente                      |
| `S`                 | Criar skill                       |
| `C`                 | Ligar skill ao agente selecionado |
| `⌘D`                | Duplicar a seleção                |
| `⌫` ou `Delete`     | Excluir a seleção                 |
| `⌘A`                | Selecionar tudo                   |
| `L`                 | Organizar                         |
| `F` ou `⌘0`         | Ajustar à tela                    |
| `⌘+` / `⌘-`         | Aproximar e afastar               |
| `Espaço` + arrastar | Mover o canvas                    |

## Organizar o layout

`L` (ou "Organizar" na dock) reposiciona os nós em camadas: orquestrador, sub-agentes, e assim por diante, respeitando a ordem das etapas. `F` ajusta o zoom para caber tudo na tela.

## Desfazer e refazer

Até 100 passos. Mudanças feitas em sequência rápida (dentro de 1 segundo) viram um passo só. Excluir um agente remove também as ligações e delegações dele; desfazer restaura tudo. A confirmação lista o que será removido.

## Problemas

O botão "Problemas", na barra, mostra o que precisa de atenção:

| Tipo  | Exemplos                                                                                        |
| ----- | ----------------------------------------------------------------------------------------------- |
| Erro  | Descrição ausente, instruções ausentes, slug repetido, limite excedido.                         |
| Aviso | Skill sem agente, agente com mais de 32 skills, skill acima de 500 linhas, ciclo, cadeia funda. |

Erros e avisos nunca impedem o salvamento.

## Salvamento

Cada mudança é gravada sozinha cerca de 800 ms depois da última edição. O chip na barra mostra Salvando, Salvo na nuvem, Erro, Offline ou Conflito. Ao voltar ao painel, o app grava o que estiver pendente. Se o workflow mudou em outro lugar (outra aba ou a IA pelo MCP), uma barra "Alterado em outro lugar" deixa você escolher entre recarregar ou manter as suas mudanças.

Pan e zoom não são gravados no servidor: ficam no navegador, por workflow.
