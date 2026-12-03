---
title: Conta
description: Cadastro, login por e-mail, Google ou GitHub, verificação, senha, tokens do MCP e exclusão da conta.
section: Conta
order: 9
---

## Criar a conta e entrar

Em [/cadastro](https://agentis.blackred.com.br/cadastro) você cria a conta com e-mail e senha, ou entra com **Google** ou **GitHub**. Para entrar depois, use [/entrar](https://agentis.blackred.com.br/entrar).

- **Senha**: de 8 a 128 caracteres.
- **Verificação de e-mail**: depois do cadastro, você recebe um link que vale 1 hora. É preciso verificar para entrar; ao abrir o link, a sessão já começa.
- **Reenviar verificação**: pela tela de login, se o link expirou.
- Os botões de Google e GitHub só funcionam quando o provedor está ligado no servidor; senão, ficam desativados.

Login, cadastro e "Esqueci a senha" passam por uma verificação de segurança da Cloudflare (Turnstile). Quase sempre ela termina sozinha em um ou dois segundos; se pedir, marque a caixa antes de enviar.

Há limite de tentativas de login por IP e por e-mail. Se aparecer um erro de excesso de tentativas, espere o tempo informado.

## Esqueci a senha

Em "Esqueci a senha", informe o e-mail. O link de redefinição vale 30 minutos e funciona uma vez. Ao redefinir, as sessões abertas são encerradas. A resposta é a mesma exista ou não a conta, para não revelar quem está cadastrado.

## Página Conta

No menu do usuário, **Conta** reúne seis seções:

| Seção          | O que faz                                                                         |
| -------------- | --------------------------------------------------------------------------------- |
| Perfil         | Nome e foto (a foto vem do Google ou GitHub; sem ela, aparecem as iniciais).      |
| Segurança      | Trocar a senha. Trocar a senha também revoga todos os tokens do MCP.              |
| Conexões       | Ligar e desligar Google e GitHub. O último método de login não pode ser removido. |
| Sessões        | Ver e encerrar sessões abertas.                                                   |
| Conectar IA    | Criar e revogar tokens do [MCP](/docs/mcp).                                       |
| Zona de perigo | Excluir a conta.                                                                  |

## Tokens do MCP

Em "Conectar IA" você cria tokens com nome, validade (7, 30, 90 ou 365 dias) e escopo (só leitura ou leitura e escrita). O valor aparece uma única vez; depois só ficam o prefixo, o último uso e o cliente. Limite de 20 tokens ativos. Passo a passo em [Conectar a IA](/docs/mcp).

## Excluir a conta

A exclusão é em dois passos: você informa a senha e o app envia um e-mail com um link de confirmação. Confirmando, **apagam-se a conta, as sessões, os workflows e os tokens**. As suas estrelas na Comunidade também são removidas. Não há como desfazer.

## Privacidade dos dados

Cada pessoa só acessa os próprios workflows e projetos. Um workflow só é visível a outras pessoas se você o compartilhar na [Comunidade](/docs/comunidade).
