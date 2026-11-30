export const meta = {
  name: 'agentis-delegacao-universal',
  description:
    'Agentis: implementa delegação universal (despacho central + recursão por processo) e quadro local de coordenação entre agentes, com testes reais',
  phases: [
    {
      title: 'Especificar',
      detail: 'arquiteto consolida o desenho com as decisões do orquestrador',
    },
    {
      title: 'Construir',
      detail: 'runtime gerado (quadro, MCP local, delegar, guard) e exportadores + app em paralelo',
    },
    { title: 'Integrar', detail: 'liga runtime ao zip e testa num repositório real' },
    {
      title: 'Julgar',
      detail: 'segurança ataca o runtime, qualidade roda de verdade, frontend julga a tela',
    },
    { title: 'Corrigir', detail: 'ajustes e verificação final' },
  ],
}
const DIR = '/Users/vagneraraujo/Documents/Github/BlackRed/agentis'
const S =
  '/Users/vagneraraujo/Documents/Github/BlackRed/agentis/docs/planejamento/delegacao-e-quadro'
const PW = '/private/tmp/agentis-pw'
const CTX = `
CONTEXTO: projeto "Agentis" em ${DIR}: monorepo npm (apps/web React+Vite, apps/api Hono+Postgres+MCP remoto, packages/core com domínio, formato .agent v2 com delegação agente->agente, exportadores puros para Claude Code, Codex/AGENTS.md, Cursor e Gemini CLI). Leia CLAUDE.md/AGENTS.md, ARCHITECTURE.md, BACKLOG.md, docs/regras-de-negocio.md, docs/exportacao.md, docs/formato-agent.md e docs/MOTION.md.
MATERIAL DO PLANEJAMENTO (LEIA os arquivos, são longos): ${S}/pesquisa-clis-sem-interface.md (CLIs sem interface: claude -p --agent, codex exec, cursor/grok, gemini/agy, permissões, sandbox), ${S}/pesquisa-mcp-local-e-ganchos.md (MCP local stdio e ganchos por ferramenta), ${S}/desenho-arquiteto.md (desenho do arquiteto), ${S}/plano-seguranca-runtime.md (plano de segurança do runtime), ${S}/revisao-qualidade.json (revisão cética com ajustes; os de gravidade alta são obrigatórios).
CLIs nesta máquina: claude 2.1.332 e codex-cli 0.172.0 instalados; gemini, agy, cursor-agent e grok não.

PEDIDO DO USUÁRIO: o fluxo de agentes exportado deve SEMPRE funcionar, independente da IA (hoje "Problemas" avisa que a cadeia Coordenador -> Revisor -> Analista passa do limite do Codex, Cursor e Gemini). Ele aprovou: (A) despacho central como padrão, (B) recursão por processo (cada delegação abre uma sessão nova e sem interface da IA, que pode delegar de novo), e (C) um quadro local de coordenação para os agentes conversarem entre si mesmo com recursão, e para NUNCA acontecer "fui mexer num arquivo e já havia alterações que não eram minhas".

DECISÕES DO ORQUESTRADOR (fixas; resolvem as contradições apontadas no julgamento):
1. Profundidade padrão 5, teto configurável até 10. Ciclo permitido, mas um mesmo agente aparece no máximo 2 vezes na pilha de uma cadeia; total de processos por árvore com teto (padrão 20). Quem conta e bloqueia é o runtime/quadro (código), nunca a aritmética do modelo.
2. Nenhum modo de "pular todas as permissões" ligado por padrão (nada de --dangerously-skip-permissions, --yolo, --full-auto sem sandbox, network_access global). Permissões mínimas por ferramenta, listadas no LEIA-ME; o usuário pode ampliar por opção explícita e documentada.
3. Sem comando "pausar" ou qualquer forma de o próprio agente desligar o guard. Falha do quadro = bloqueio com mensagem clara + comando de diagnóstico (doctor), não desligamento silencioso.
4. O quadro NÃO copia conteúdo de arquivos: guarda só hashes; diffs vêm do git (git diff) quando houver repositório.
5. Garantia de "nunca mexer em alteração alheia" cobre: (a) linha de base no começo da sessão (git status + hash dos arquivos já modificados/não rastreados), então mudança pré-existente também barra a edição até o agente reconhecer; (b) guard antes de editar (hash atual vs. hash lido/linha de base vs. reservas de outros); (c) reconciliação ao terminar (compara o que mudou de fato no working tree com o que foi anunciado no quadro e publica/acusa o que não bate, inclusive edição por shell). Textos do app e do LEIA-ME dizem com precisão o que é bloqueio automático (ganchos) e o que é protocolo por ferramenta — nada de prometer além.
6. Formato de pedido de delegação no modo A: um único bloco cercado tolerante, ex. \`\`\`agentis-delegar seguido de JSON {"para": "<slug>", "tarefa": "...", "retomar": "..."} \`\`\`; parser tolerante (aceita texto antes/depois, ignora espaços, mensagens de erro explícitas). Quando o MCP local estiver disponível, preferir a ferramenta bus_delegate. Pedido malformado gera erro VISÍVEL ao principal e ao sub, nunca descarte silencioso. O principal mantém um resumo de trabalho do sub para a retomada (texto "retomar") e o LEIA-ME diz que a retomada reinicia o contexto do sub.
7. Modo B (recursão por processo) nesta entrega: Claude Code e Codex (testáveis aqui). Cursor/Grok e Gemini/Antigravity: modo A + quadro por protocolo/MCP, com o modo B marcado como "não verificado" e desligado por padrão para eles. O delegar roda a sessão filha em segundo plano com consulta de resultado (delegar iniciar / delegar esperar <id> com espera curta repetível / delegar resultado <id>), porque o shell do pai tem tempo máximo (Claude 2 a 10 min). Sem injeção: tarefa por arquivo/stdin/argv, nunca interpolada em shell. Codex: o doctor avisa que ganchos em exec exigem confiança prévia em /hooks e mostra como aprovar; nunca usa o bypass de confiança.
8. Raiz do projeto em tempo de execução: git rev-parse --show-toplevel (funciona em worktree), com fallback para a pasta que contém .agentis; caminhos relativos nos configs.
9. Runtime gerado modular: vários arquivos .mjs pequenos e legíveis (ex.: .agentis/bin/agentis.mjs como entrada fina + .agentis/lib/*.mjs por assunto: quadro, lock, hash/linha-de-base, guard, delegar, mcp-stdio, doctor), sem dependências externas, Node 18+; os modelos ficam no packages/core como arquivos-fonte de verdade (não strings gigantes escritas à mão: arquivos .mjs reais no repositório, lidos/embutidos no build e testados executando).
10. Lock entre processos: lock curto só para o append e a atualização de estado, com TTL folgado (ex.: 30 s), renovação, e hashes calculados FORA do lock; leituras não pegam o lock global. Windows: mkdir-lock com tentativas e tolerância a EBUSY; documentar o que não foi testado.
11. Identidade: cada sessão/sub recebe AGENTIS_AGENT e AGENTIS_SESSION; no modo A os despachos do principal registram o agente despachado no quadro (bus_dispatch) para que ganchos/guard saibam de quem é cada edição; dois subs no mesmo arquivo em paralelo = o segundo é bloqueado pela reserva.
12. O aviso de "passa do limite" em Problemas some; ciclo vira aviso informativo; o diálogo de exportação mostra o modo de delegação (Despacho central / Sessões novas), quadro ligado/desligado, profundidade, e por destino o que é automático e o que é protocolo. As opções ficam salvas no workflow (se mudar o schema do .agent: nova versão + migração + fixture).
13. Sem comentários no código. Interface em pt-BR. Não fazer commit nem push. Sem atribuição de IA em nenhum arquivo.
Toda troca de tela, de estado e todo gesto tem transição suave, pelo documento 16 da user-experience.`

phase('Especificar')
const spec = await agent(
  `Modo: planejar. Carregue suas skills architecture, product e ai-features.
${CTX}
Consolide UMA especificação final e sem contradições para os executores, aplicando as decisões do orquestrador e TODOS os ajustes do julgamento (${S}/revisao-qualidade.json). Entregue em Markdown:
1. Regras de negócio novas numeradas (sequência de docs/regras-de-negocio.md) e itens do BACKLOG.md com critérios de aceite verificáveis.
2. Árvore exata do .zip (4 destinos + .agentis/), com o conteúdo-modelo de cada arquivo gerado (protocolo de delegação e protocolo do quadro em texto final, configs MCP e de ganchos por destino com caminhos e formatos conferidos nas pesquisas).
3. Especificação do runtime: comandos (agentis status|read|post|claim|release|check|guard|baseline|reconcile|doctor|delegar iniciar|esperar|resultado|cancelar, agentis mcp), variáveis AGENTIS_*, schema dos eventos e do estado, algoritmo de lock, linha de base, guard, reconciliação, delegação por ferramenta (flags exatas do claude e do codex), códigos de saída, limites, logs.
4. Onde mora cada coisa no monorepo e a FRONTEIRA entre dois executores paralelos: (E1) runtime em packages/runtime (pacote novo; arquivos .mjs reais + função pura que devolve a lista {path, content} do runtime para dadas opções + testes executando os scripts de verdade em diretório temporário) e (E2) exportadores/Problemas/opções/schema do .agent em packages/core e diálogo de exportação/Problemas em apps/web. O contrato entre eles (assinatura da função do runtime, nomes de opções, caminhos) definido aqui com exatidão.
5. Lista de testes por executor, incluindo os de segurança do plano e um teste ponta a ponta para a integração (descompactar num repositório git temporário, rodar doctor, simular dois agentes concorrentes no quadro, edição alheia pré-existente barrada, edição por shell acusada na reconciliação, delegar com CLI falso em 6 níveis e ciclo, e execuções REAIS curtas com as duas CLIs instaladas: claude -p --agent com modelo haiku e --max-budget-usd 0.20, e codex exec com o modelo rápido/barato e esforço baixo, tarefas triviais, provando em cada uma sessão nova -> delegar -> sessão neta -> quadro, e uma cadeia mista claude -> codex).
Não altere arquivos.`,
  {
    label: 'arquiteto: especificação final',
    phase: 'Especificar',
    agentType: 'zero-to-sys:zero-to-sys-arquiteto',
    effort: 'high',
  },
)
if (!spec) return { erro: 'especificação falhou' }

phase('Construir')
const [rt, ex] = await parallel([
  () =>
    agent(
      `Modo: executar. Carregue as skills coding, quality, security e ai-features.
${CTX}
ESPECIFICAÇÃO FINAL (aprovada):
${spec}
SUA PARTE: E1, o runtime, em packages/runtime (pacote novo do monorepo, registrado nos workspaces, tsconfig/lint/vitest como os outros). Não toque em packages/core, apps/web nem apps/api (outro executor está lá agora), exceto registrar o pacote na raiz (package.json workspaces, vitest.config.ts) se for preciso.
Entregue os scripts .mjs reais (entrada fina + módulos pequenos), o servidor MCP stdio (sem dependências: implemente o JSON-RPC mínimo do MCP sobre stdio, ou justifique), o delegar com as flags do claude e do codex, guard/linha de base/reconciliação, doctor, e a função pura do contrato que devolve os arquivos do runtime. Testes que EXECUTAM os scripts com node em diretório temporário (git init real): posts concorrentes de vários processos sem linha corrompida, claim conflitante, lease expirado, edição alheia pré-existente barrada, edição de outro agente barrada, edição por shell acusada no reconcile, MCP stdio com cliente (initialize, tools/list, tools/call), delegar com CLI falso (stub) em 6 níveis, ciclo (agente 3x na pilha recusado), teto de processos, timeout e cancelamento matando a árvore, argumentos com aspas, $(), crase, ; e quebras de linha sem injeção, caminhos com ../ recusados.
Verifique de verdade: typecheck, lint, testes do pacote. Devolva: arquivos, comandos do runtime, a função do contrato exata e os resultados reais.`,
      {
        label: 'executor E1: runtime',
        phase: 'Construir',
        agentType: 'zero-to-sys:zero-to-sys-executor',
        effort: 'high',
      },
    ),
  () =>
    agent(
      `Modo: executar. Carregue as skills coding, quality, user-experience (documento 16), design e ai-features.
${CTX}
ESPECIFICAÇÃO FINAL (aprovada):
${spec}
SUA PARTE: E2. packages/core (exportadores dos 4 destinos no modo A com o protocolo de delegação e do quadro, orquestrador como sessão principal e demais agentes nível 1, mapa do grafo, entradas por raiz, configs MCP/ganchos por destino; opções de exportação; schema do .agent com migração se mudar; Problemas sem o aviso de limite e com ciclo informativo) e apps/web (diálogo de exportação com as opções e o quadro por destino "automático x protocolo", textos de Problemas, prévia da árvore). Para incluir os arquivos do runtime no zip, use o contrato definido na especificação importando de packages/runtime; se o pacote ainda não existir quando você precisar compilar, crie só um stub mínimo nesse contrato e avise (o outro executor está criando packages/runtime agora; não escreva os scripts do runtime).
Testes: exportadores por destino (arquivos, frontmatter/TOML/JSON válidos, protocolo presente, cadeia de 6 níveis e ciclo exportam sem aviso de limite), migração do .agent, Problemas, componente do diálogo. Verifique de verdade: typecheck, lint, testes e build. Devolva o que mudou por arquivo, transições/gestos com tokens e resultados reais.`,
      {
        label: 'executor E2: exportadores + app',
        phase: 'Construir',
        agentType: 'zero-to-sys:zero-to-sys-executor',
        effort: 'high',
      },
    ),
])

phase('Integrar')
const integ = await agent(
  `Modo: executar. Carregue as skills coding, quality, security e ai-features.
${CTX}
ESPECIFICAÇÃO FINAL:
${spec}
RELATO E1 (runtime): ${rt || '(sem relato: leia packages/runtime)'}
RELATO E2 (exportadores + app): ${ex || '(sem relato: leia packages/core e apps/web)'}
SUA PARTE: integrar. Remova stubs, ligue o runtime real ao zip, alinhe nomes. Atualize README.md, docs/exportacao.md (com a tabela por ferramenta: o que é automático e o que é protocolo), docs/regras-de-negocio.md, ARCHITECTURE.md, BACKLOG.md e um docs/delegacao-e-quadro.md.
Teste ponta a ponta DE VERDADE (num diretório temporário fora do projeto, apague ao fim): gere pelo código o .zip de um workflow com orquestrador -> revisor -> analista -> sub do analista (4 níveis), um ciclo e skills; descompacte num repositório git novo com alguns arquivos; rode o doctor; simule dois agentes concorrentes; confirme que edição alheia pré-existente é barrada e que edição por shell é acusada na reconciliação; rode delegar com CLI falso em 6 níveis; e faça UMA execução REAL curta com o claude instalado (modelo haiku, --max-budget-usd 0.20 por sessão, tarefa trivial como criar um arquivo de texto), provando: sessão principal -> delegar -> sessão filha -> delegar -> sessão neta, eventos no quadro, guard bloqueando um arquivo reservado. Faça também a mesma prova REAL com o codex instalado (codex exec, modelo rápido/barato do 'codex debug models' ou equivalente, esforço baixo, tarefa trivial, sandbox workspace-write, sem bypass de aprovação nem de confiança de ganchos), e uma cadeia mista claude -> codex -> claude. Se o codex exigir aprovar ganchos em /hooks, registre isso como passo do doctor/LEIA-ME e teste o que funciona sem ganchos. NÃO altere nenhuma configuração global do usuário (~/.claude, ~/.codex).
Depois: npm run check na raiz; suba npm run dev e, com Playwright headless (${PW}, use 127.0.0.1), abra o diálogo de exportação de um workflow com cadeia longa e confira que não há aviso de limite e que as opções aparecem; capture telas. Encerre web e API ao final (Postgres pode ficar). Devolva o que viu passo a passo, o que falhou e corrigiu, custo real das execuções do claude e do codex e o resultado de cada verificação.`,
  {
    label: 'executor: integração + teste real',
    phase: 'Integrar',
    agentType: 'zero-to-sys:zero-to-sys-executor',
    effort: 'high',
  },
)

phase('Julgar')
const VERDICT = {
  type: 'object',
  properties: {
    veredito: { type: 'string', enum: ['aprovado', 'aprovado com ajustes', 'reprovado'] },
    ajustes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          gravidade: { type: 'string', enum: ['alta', 'media', 'baixa'] },
          arquivo: { type: 'string' },
          problema: { type: 'string' },
          correcao: { type: 'string' },
        },
        required: ['gravidade', 'problema', 'correcao'],
      },
    },
    resumo: { type: 'string' },
  },
  required: ['veredito', 'ajustes', 'resumo'],
}
const relato = `Relato da integração:\n${integ || '(sem relato)'}`
const [jSeg, jQual, jFront] = await parallel([
  () =>
    agent(
      `Modo: julgar. Carregue suas skills security e audit.
${CTX}
${relato}
ATAQUE o runtime gerado de verdade: gere um zip pelo código, descompacte num repositório git temporário fora do projeto e tente: injeção de comando pelo nome do agente, pela tarefa, pelo caminho de arquivo e pelo JSON do pedido de delegação; path traversal e links simbólicos no quadro/guard; recursão descontrolada (profundidade, ciclo, quantidade de processos); deixar processos órfãos após timeout/cancelar; um agente desligar o guard ou forjar evento de outro agente; prompt injection pelo resumo de evento; segredos em logs/quadro; configs de ferramenta com permissões largas; quadro/logs entrando no git. Use CLI falso; não rode IA de verdade. Apague o que criar. Só relate o que confirmou, com entrada -> resultado errado -> correção. Não altere arquivos do projeto.`,
      {
        label: 'segurança: ataca runtime',
        phase: 'Julgar',
        agentType: 'zero-to-sys:zero-to-sys-seguranca',
        effort: 'high',
        schema: VERDICT,
      },
    ),
  () =>
    agent(
      `Modo: julgar. Carregue suas skills coding, quality e ia.
${CTX}
${relato}
Julgue com olhar cético, EXECUTANDO: rode npm run check; gere zips dos 4 destinos e confira cada arquivo (frontmatter/TOML/JSON válidos, protocolo e mapa do grafo coerentes com o canvas, configs MCP/ganchos nos caminhos e formatos das pesquisas em ${S}); no repositório temporário, reproduza o caso do usuário ("fui mexer num arquivo e já havia alterações que não eram minhas") por todas as rotas: alteração pré-existente, outro agente, shell, editor do usuário durante a sessão — e diga para cada rota e cada ferramenta se é bloqueado, acusado ou passa; confira que o LEIA-ME e a tela não prometem além disso. Código legível (módulos pequenos, sem comentários), testes cobrindo os critérios do BACKLOG. Não rode IA de verdade. Apague o que criar. Cada ajuste com arquivo, entrada -> resultado errado e correção. Não altere arquivos do projeto.`,
      {
        label: 'qualidade: julga executando',
        phase: 'Julgar',
        agentType: 'zero-to-sys:zero-to-sys-qualidade',
        effort: 'high',
        schema: VERDICT,
      },
    ),
  () =>
    agent(
      `Modo: julgar. Carregue suas skills user-experience (documento 16) e design.
${CTX}
${relato}
Julgue a interface nova (diálogo de exportação com modo de delegação, quadro, profundidade e a tabela automático x protocolo por destino; Problemas sem aviso de limite) contra docs/MOTION.md: suba banco, API e web (README), entre com o usuário demo, abra um workflow com cadeia longa e o diálogo de exportação, use Playwright headless em ${PW} (escreva scripts .mjs nessa pasta, URLs com 127.0.0.1, capture e leia as imagens com Read; para movimento, sequências de quadros). Clareza dos textos para quem não é técnico, layout em 1280/1920/390 px, transições. Encerre o que subir. Cada ajuste com arquivo, problema e correção concreta. Não altere arquivos.`,
      {
        label: 'frontend: julga diálogo',
        phase: 'Julgar',
        agentType: 'zero-to-sys:zero-to-sys-frontend',
        effort: 'high',
        schema: VERDICT,
      },
    ),
])
const ajustes = [
  ...((jSeg && jSeg.ajustes) || []).map((a) => ({ ...a, de: 'seguranca' })),
  ...((jQual && jQual.ajustes) || []).map((a) => ({ ...a, de: 'qualidade' })),
  ...((jFront && jFront.ajustes) || []).map((a) => ({ ...a, de: 'frontend' })),
]
log(
  `Julgamento: seguranca=${jSeg ? jSeg.veredito : '-'}, qualidade=${jQual ? jQual.veredito : '-'}, frontend=${jFront ? jFront.veredito : '-'}; ${ajustes.length} ajustes`,
)
let fix = null
if (ajustes.length) {
  phase('Corrigir')
  fix = await agent(
    `Modo: executar. Carregue as skills coding, quality, security e user-experience (documento 16).
${CTX}
Aplique TODOS os ajustes abaixo, conferindo cada um antes; se um estiver errado, não aplique e diga por quê. Para cada bug de lógica ou segurança, um teste que falharia antes.
AJUSTES (JSON):
${JSON.stringify(ajustes, null, 1)}
Depois rode e relate o resultado real: npm run check; o teste ponta a ponta do runtime com CLI falso num repositório temporário (apague ao fim); e confira o diálogo de exportação no Playwright headless (${PW}, 127.0.0.1). Não rode IA de verdade. Atualize BACKLOG.md. Encerre web e API (Postgres pode ficar). Devolva ajuste a ajuste e as verificações.`,
    {
      label: 'executor: correções',
      phase: 'Corrigir',
      agentType: 'zero-to-sys:zero-to-sys-executor',
      effort: 'high',
    },
  )
}
return {
  especificacao: spec,
  integracao: integ,
  vereditos: { seguranca: jSeg, qualidade: jQual, frontend: jFront },
  correcoes: fix,
}
