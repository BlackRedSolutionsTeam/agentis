---
title: Projetos e painel
description: Organizar workflows em projetos, buscar, duplicar, excluir com desfazer e entender o salvamento.
section: Usando o canvas
order: 5
---

## Painel

Depois do login, o painel lista seus workflows com uma miniatura do grafo (delegações e ligações em cores diferentes). Conta nova abre vazia, com "Novo workflow" e "Carregar exemplo".

- **Novo workflow** (ou `N`): pede o nome e o projeto. "Time de exemplo" cria um time de revisão de código pronto para explorar.
- **Buscar** (`/`): procura no nome e na descrição.
- **Ordenar**: por atualização (padrão), criação ou nome, crescente ou decrescente.
- **Exibição**: grade ou lista.

## Ações de um workflow

No menu do card, ou pelo teclado:

| Ação             | Atalho   | Observação                                  |
| ---------------- | -------- | ------------------------------------------- |
| Renomear         | `F2`     |                                             |
| Duplicar         |          | A cópia fica no mesmo projeto do original.  |
| Mover de projeto |          | Também arrastando o card para o projeto.    |
| Compartilhar     |          | Publica na [Comunidade](/docs/comunidade).  |
| Excluir          | `Delete` | Pede confirmação com o nome e as contagens. |

### Excluir e desfazer

Depois de excluir aparece o aviso "Desfazer" por 8 segundos. A exclusão é branda: o workflow some da lista, mas o servidor o guarda por 1 hora e pode restaurá-lo. Passado esse tempo, ele sai de vez. Se o projeto dele ainda existir, o workflow volta para lá; senão, volta para "Sem projeto".

## Projetos

Projetos agrupam workflows (por cliente, tema ou time). Regras:

- Um workflow fica em no máximo um projeto. Sem projeto, aparece em "Sem projeto".
- Nome de 1 a 80 caracteres, único entre os seus projetos (sem diferenciar maiúsculas nem acentos).
- Cada projeto tem uma cor. Sem escolha, o app usa a cor menos usada.
- A ordem é manual. Projeto novo entra no fim.
- Mover workflows de um projeto para outro não altera o workflow (nem a data de atualização).

### Excluir um projeto

Pede confirmação e diz quantos workflows passam para "Sem projeto". **Os workflows nunca são excluídos junto.** Há "Desfazer" por 8 segundos, e o servidor aceita restaurar o projeto por 1 hora.

## Salvamento

O salvamento é automático, com controle de `revision`: se outro lugar alterou o workflow, nada é sobrescrito sem você decidir. Detalhes em [Canvas](/docs/canvas#salvamento).
