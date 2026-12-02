# Contribuindo

Contribuições são bem-vindas, dentro dos termos da [LICENSE](LICENSE).

## Termos da contribuição

Ao abrir um pull request você declara ser autor do que envia e concorda que ele seja distribuído sob a LICENSE do projeto. O titular, Vagner Araújo (BlackRed), pode relicenciar o projeto, inclusive para uso comercial, incluindo as contribuições recebidas.

## Como contribuir

1. Abra uma issue descrevendo a mudança antes de começar algo grande.
2. `cp .env.example .env`, `npm install` e `npm run dev`.
3. Leia `AGENTS.md`, `ARCHITECTURE.md` e `docs/regras-de-negocio.md`. Siga as convenções (sem comentários no código, `packages/core` puro, rotas da API com teste de negação).
4. Rode `npm run check` antes de abrir o PR. Ele precisa passar.
5. Mudou recurso visível ao usuário: atualize a doc em `apps/site/src/content/docs`.

## Segurança

Vulnerabilidades seguem o [SECURITY.md](SECURITY.md), não issues públicas.
