---
title: Conceitos
description: Workflow, agente, skill, ligação, delegação e papel derivado, com as regras de cada um.
section: Introdução
order: 2
---

## Workflow

Um workflow é um time. Tem nome, descrição, agentes, skills, ligações e delegações. Fica no servidor, só você o vê (outro usuário recebe "não encontrado") e cada gravação sobe uma `revision`, usada para detectar edição concorrente. Veja [Projetos e painel](/docs/projetos-e-painel).

## Agente

Campos de um agente:

| Campo       | Regra                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------- |
| Nome        | Obrigatório, 1 a 80 caracteres. Pode repetir.                                               |
| Slug        | Identificador do agente: minúsculas, números e hífen, até 64 caracteres. Único no workflow. |
| Descrição   | Obrigatória, até 1.024 caracteres, uma linha. Diz quando usar o agente.                     |
| Instruções  | Obrigatórias, Markdown, até 100.000 caracteres.                                             |
| Cor e ícone | Uma de 8 cores e um de 24 ícones.                                                           |
| Modelo      | Texto livre opcional (até 100 caracteres). Vazio herda o da ferramenta.                     |
| Ferramentas | Lista opcional (até 50). Vazio herda todas. O Agentis só guarda os nomes.                   |

O slug nasce do nome (sem acentos, minúsculas). Renomear não muda o slug, exceto enquanto ele ainda é o padrão (`novo-agente`): ao sair do campo Nome, ele é refeito uma vez a partir do nome novo.

## Skill

Uma skill tem nome, slug, descrição, instruções em Markdown e até 20 arquivos de apoio. Skill acima de 500 linhas gera aviso. Veja [Skills](/docs/skills).

## Ligação: agente → skill

"Este agente acessa esta skill". Não tem atributos. No canvas aparece como chip de skill no card do agente, não como linha. Uma skill sem nenhum agente é permitida e gera o aviso "sem agente". Um agente com mais de 32 skills gera aviso, porque o Claude Code pré-carrega só as 32 primeiras.

## Delegação: agente → agente

"A delega para B". É a linha que você vê no canvas, com direção: da saída (direita) de A para a entrada (esquerda) de B.

- Um agente não delega para ele mesmo.
- Delegação repetida no mesmo sentido é ignorada ("Já delega").
- O sentido contrário (B → A, com A → B existindo) é permitido e forma um ciclo.
- **Etapa** (1 a 20, opcional): ordena os sub-agentes de um mesmo agente. A etapa 1 roda primeiro, os da mesma etapa podem rodar juntos e a seguinte espera a anterior. Defina em "Ordem dos sub-agentes", no painel do agente, a partir de 2 sub-agentes.

## Papel derivado

O papel é calculado a cada mudança e nunca gravado:

| Papel        | Quando                                        |
| ------------ | --------------------------------------------- |
| Orquestrador | Delega para alguém e ninguém delega para ele. |
| Sub-agente   | Alguém delega para ele (pode delegar também). |
| Agente       | Não tem delegação em nenhum sentido.          |

Num ciclo que ninguém de fora aciona, todos os membros são sub-agentes. O papel aparece como selo no nó e no cabeçalho do painel.

## Cadeia e ciclo

A cadeia é o número de agentes no caminho mais longo a partir de um orquestrador. A profundidade de referência é 5 (configurável de 2 a 10 no documento): acima dela, a aba Problemas mostra o aviso `delegation-cut`. Nada é bloqueado.

Ciclo é só informativo: o aviso diz que cada agente pode atuar até duas vezes na cadeia e sugere dizer nas instruções quando parar.
