# Coleta rápida para eventos do mesmo dia: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** coletar perfis prioritários seis vezes por dia, das 9h às 19h, dentro do limite atual da Apify e sem períodos descobertos.

**Architecture:** um planejador decide, sem chamar a Apify, se há rodada devida, quais perfis entram e desde quando. O pipeline ganha um modo de detecção em duas etapas (básico, depois detalhes só do necessário). O merge grava o estado da coleta junto com os eventos.

**Tech Stack:** Node 22 (ESM, `node --test`), GitHub Actions, Apify `instagram-post-scraper`, Google Apps Script.

**Spec:** `docs/superpowers/specs/2026-12-22-coleta-mesmo-dia-design.md`

## Global Constraints

- Fuso sempre `America/Maceio`; nunca o da máquina.
- Rodadas: 9h, 11h, 13h, 15h, 17h e 19h. Rodadas reduzidas: 9h, 13h e 17h.
- Sem teto fixo de prioritários: a cota decide. Menos de 15 reduz as rodadas; histórico de 21 dias; perfil novo por 14 dias, em até 20% das vagas.
- Folga da janela: 15 minutos. Limite por perfil: 3, ou 5 se a janela passar de 6 horas.
- Preços: US$ 0,0015 por linha básica e US$ 0,0023 por linha detalhada. Pausa em 90% do limite.
- Posts curados e backfill de perfis novos continuam no actor atual.
- Nenhuma dependência nova. Teste novo entra em `scripts/test-suites.json`.
- Nunca ler nem imprimir `.env`; nenhum token em código, log ou planilha.
- Código, mensagens e documentação em português.
- Trabalhar em `feat/coleta-mesmo-dia`, criada a partir de `main`, não da branch do carrossel. Levar para ela o desenho e este plano, hoje sem commit.
- Commits terminam com `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. **Post novo que falha no Gemini ou no detalhe:** a janela não pode passar por cima dele; é tentado de novo por até 48h (Tarefas 1 e 5).
2. **Rodada das 9h perdida ou com lote falho:** os perfis não prioritários entram na rodada seguinte, não só amanhã (Tarefa 2).
3. **Estado ausente ou corrompido:** a coleta segue com janela de 24h em vez de parar (Tarefa 1).
4. **Perfil sem nenhuma linha no retorno:** com o run concluído, conta como lido; não vira falha eterna (Tarefa 4).
5. **Post em colaboração visto por dois perfis:** gera um só evento, sem local herdado do perfil errado (Tarefas 3 e 5).

## Arquivos

| Arquivo | Papel |
| --- | --- |
| `scripts/lib/collection-state.mjs` | Ler e avançar o estado; funções puras |
| `scripts/lib/collection-plan.mjs` | Rodada devida, prioridade, cota e grupos; funções puras |
| `scripts/lib/post-scraper.js` | Entradas do actor, seleção de detalhes e autoria |
| `scripts/ingest/plan-round.mjs` | CLI do planejador; substitui `profile-chunks.mjs` |
| `scripts/ingest/collection-state.json` | Estado versionado |
| `scripts/apps-script/disparo-coleta.gs` | Gatilho da planilha |

Alterados: `apify-client.js`, `instagram-pipeline.js`, `merge-chunks.mjs`, `instagram-profiles.json`, os dois workflows, `test-suites.json` e a documentação.

---

### Task 1: Estado da coleta

**Files:**
- Create: `scripts/lib/collection-state.mjs`, `scripts/ingest/collection-state.json`
- Test: `scripts/tests/fetch/test-collection-state.mjs`; registrar em `fetch`

**Interfaces:**
- Produces:
  - `State = { version: 1, lastRound: string|null, dayPlan: DayPlan|null, profiles: Record<string, { checkedAt: string, since: string }> }`. Arquivo inicial: `{ "version": 1, "lastRound": null, "dayPlan": null, "profiles": {} }`.
  - `DayPlan = { date: 'YYYY-MM-DD', rounds: number[], priority: string[], quotaUsd: number|null }`
  - `ChunkReport = { usernames: string[], startedAt: ISO, ok: boolean, rows: number, known: number, fresh: number, detailed: number, costUsd: number, lagMinutes: number[], failedPosts: { username: string, postedAt: ISO }[] }`
  - `normalizeState(raw: unknown): State`
  - `windowStart(state: State, username: string, now: Date): Date`
  - `advanceState(state: State, { round: string|null, dayPlan: DayPlan|null, reports: ChunkReport[] }): State`

`checkedAt` é o início da última leitura concluída. `since` é o ponto de onde a próxima busca parte.

- [ ] **Step 1: Escrever os testes**

```js
const now = new Date('2026-12-23T14:00:00Z');
const base = { usernames: ['a'], startedAt: '2026-12-23T14:00:00.000Z', ok: true, failedPosts: [] };

test('estado ausente ou inválido vira estado vazio', () => {
  for (const raw of [null, undefined, [], 'x', { profiles: 3 }]) {
    assert.deepEqual(normalizeState(raw), { version: 1, lastRound: null, dayPlan: null, profiles: {} });
  }
});
test('perfil sem histórico busca 24h; com histórico desconta 15 min', () => {
  const s = normalizeState({ profiles: { a: { checkedAt: '2026-12-23T12:00:00.000Z', since: '2026-12-23T12:00:00.000Z' } } });
  assert.equal(windowStart(s, 'a', now).toISOString(), '2026-12-23T11:45:00.000Z');
  assert.equal(windowStart(s, 'novo', now).toISOString(), '2026-12-22T14:00:00.000Z');
});
test('janela nunca passa de 7 dias', () => {
  const s = normalizeState({ profiles: { a: { checkedAt: '2026-11-01T00:00:00.000Z', since: '2026-11-01T00:00:00.000Z' } } });
  assert.equal(windowStart(s, 'a', now).toISOString(), '2026-12-16T14:00:00.000Z');
});
test('lote com sucesso avança; lote com falha mantém o ponto anterior', () => {
  const s = normalizeState({ profiles: { b: { checkedAt: 'x', since: '2026-12-23T10:00:00.000Z' } } });
  const next = advanceState(s, { round: '2026-12-23T11', dayPlan: null, reports: [base, { ...base, usernames: ['b'], ok: false }] });
  assert.equal(next.profiles.a.since, base.startedAt);
  assert.equal(next.profiles.b.since, '2026-12-23T10:00:00.000Z');
  assert.equal(next.lastRound, '2026-12-23T11');
});
test('post com falha segura a janela por até 48h', () => {
  const run = (postedAt) => advanceState(normalizeState(null), {
    round: null, dayPlan: null, reports: [{ ...base, failedPosts: [{ username: 'a', postedAt }] }],
  }).profiles.a;
  assert.equal(run('2026-12-23T13:00:00.000Z').since, '2026-12-23T13:00:00.000Z');
  assert.equal(run('2026-12-23T13:00:00.000Z').checkedAt, base.startedAt);
  assert.equal(run('2026-12-20T13:00:00.000Z').since, base.startedAt);
});
test('sem nenhum lote concluído, a rodada continua devida', () => {
  const next = advanceState(normalizeState(null), { round: '2026-12-23T11', dayPlan: null, reports: [{ ...base, ok: false }] });
  assert.equal(next.lastRound, null);
});
```

- [ ] **Step 2: Rodar e ver falhar:** `node --test scripts/tests/fetch/test-collection-state.mjs`. Esperado: módulo não encontrado.
- [ ] **Step 3: Implementar as três funções.** Entradas de perfil com data inválida são descartadas em `normalizeState`. `advanceState` não muta a entrada; `dayPlan: null` preserva o plano existente.
- [ ] **Step 4: Rodar de novo.** Esperado: todos passam.
- [ ] **Step 5: Commit:** `[feat]: estado da coleta por perfil`

---

### Task 2: Planejador da rodada

**Files:**
- Create: `scripts/lib/collection-plan.mjs`
- Modify: `scripts/ingest/instagram-profiles.json` (`"restricted": true` em `feiraverdemaceio`, `cervejariadeodora` e `hopbroscervejaria`)
- Test: `scripts/tests/fetch/test-collection-plan.mjs`; registrar em `fetch`

**Interfaces:**
- Consumes: `State`, `DayPlan`, `windowStart` (Tarefa 1).
- Produces:
  - `FULL_ROUNDS = [9,11,13,15,17,19]`, `REDUCED_ROUNDS = [9,13,17]`
  - `postedAtFromMediaId(id: string): Date|null` = `(BigInt(id) >> 23n) + 1314220021721n` ms
  - `resolveRound({ state, now: Date, origin: 'schedule'|'trigger'|'manual' }): string|null`, no formato `YYYY-MM-DDTHH`
  - `selectPriority({ profiles, cache, events, now, maxPriority: number }): { selected: { username, reason: 'manual'|'novo'|'mesmo dia' }[], leftOut: string[] }`
  - `planQuota({ usageUsd, limitUsd, cycleEnd, now, activeProfiles: number, stopRatio = 0.9 }): { quotaUsd: number|null, maxPriority: number, rounds: number[] }`
  - `selectRoundProfiles({ profiles, state, dayPlan, now }): string[]`
  - `groupByWindow({ usernames, state, now, size = 25 }): { profiles: string[], since: ISO, limit: 3|5 }[]`

**Regras**
- *Rodada:* a mais recente do dia que já começou. É `null` se igual a `state.lastRound` ou anterior às 9h. `schedule` espera 20 minutos. Usa as rodadas do `dayPlan` de hoje; sem ele, `FULL_ROUNDS`. `manual` ignora a conclusão e, antes das 9h, devolve `null`, mas o CLI coleta mesmo assim.
- *Prioridade:* `enabled === false` e `restricted` ficam fora. Qualifica quem tem `priority: true`, `addedAt` nos últimos 14 dias ou ao menos um post de mesmo dia em 21 dias; `priority: false` exclui. Preenche `maxPriority` nesta ordem: manuais; novos, do mais recente ao mais antigo, até `floor(0,2 × maxPriority)`; perfis com post de mesmo dia, por posts de mesmo dia, posts com evento, total de posts e ordem alfabética; novos excedentes, se sobrar vaga. Um novo excedente com post de mesmo dia concorre no terceiro grupo. `leftOut` lista os qualificados que não couberam.
- *Histórico:* usa `postedAt` e `sameDay` da entrada do cache quando existem (Tarefa 5). Nas antigas, deriva a data do id e compara o dia em Maceió com `events[].date`. Sem `username`, extrai de `ig-<usuario>-<id>-<n>`.
- *Cota:* `quota = (stopRatio × limite − uso) / dias restantes`, com dias = teto da diferença até `cycleEnd`, mínimo 1. `N = floor((quota − 0,0025 × ativos) / (0,0015 × (rodadas − 1)))`, entre 0 e o total de ativos. Os US$ 0,0025 somam a leitura diária e a reserva de US$ 0,001 para detalhes. Se N < 15 com seis rodadas, recalcula com três. Uso desconhecido: 40% dos ativos, seis rodadas, `quotaUsd: null`.
- *Perfis da rodada:* prioritários mais todo perfil ativo sem `checkedAt` hoje. Restritos só entram com `checkedAt` ausente ou de 7 dias ou mais.
- *Grupos:* faixas de idade da janela de até 3h, 16h, 30h e acima; depois lotes de `size`. `since` é o ponto mais antigo do lote.

- [ ] **Step 1: Escrever os testes**

```js
const at = (hm) => new Date(`2026-12-23T${hm}:00-03:00`);
const empty = normalizeState(null);

test('rodada devida respeita horário, conclusão e espera da reserva', () => {
  const r = (hm, origin = 'trigger', state = empty) => resolveRound({ state, now: at(hm), origin });
  assert.equal(r('08:59'), null);
  assert.equal(r('11:01'), '2026-12-23T11');
  assert.equal(r('11:10', 'schedule'), null);
  assert.equal(r('11:20', 'schedule'), '2026-12-23T11');
  assert.equal(r('12:50', 'trigger', { ...empty, lastRound: '2026-12-23T11' }), null);
  assert.equal(r('12:50', 'manual', { ...empty, lastRound: '2026-12-23T11' }), '2026-12-23T11');
  assert.equal(r('15:30'), '2026-12-23T15'); // as perdidas não se acumulam
});
test('plano reduzido usa 9h, 13h e 17h só no próprio dia', () => {
  const dayPlan = { date: '2026-12-23', rounds: [9, 13, 17], priority: [], quotaUsd: 0.2 };
  assert.equal(resolveRound({ state: { ...empty, dayPlan }, now: at('11:30'), origin: 'trigger' }), '2026-12-23T09');
  assert.equal(resolveRound({ state: { ...empty, dayPlan: { ...dayPlan, date: '2026-12-22' } }, now: at('11:30'), origin: 'trigger' }), '2026-12-23T11');
});
test('cota: cresce com o limite, cai com mais perfis e corta rodadas no aperto', () => {
  const q = (usageUsd, cycleEnd, extra = {}) => planQuota({ usageUsd, limitUsd: 19, cycleEnd, now: at('09:00'), activeProfiles: 100, ...extra });
  const full = '2027-01-20T23:59:59Z'; // 29 dias
  assert.deepEqual([q(0, full).maxPriority, q(0, full).rounds.length], [45, 6]);
  assert.deepEqual([q(0, full, { activeProfiles: 200 }).maxPriority, q(0, full, { activeProfiles: 200 }).rounds.length], [29, 3]);
  assert.deepEqual([q(0, full, { activeProfiles: 200, limitUsd: 37 }).maxPriority, q(0, full, { activeProfiles: 200, limitUsd: 37 }).rounds.length], [86, 6]);
  const tight = q(8.1, '2027-01-11T23:59:59Z'); // 9,00 / 20 dias = 0,45
  assert.deepEqual([tight.maxPriority, tight.rounds.length], [26, 6]);
  const critical = q(11.1, '2027-01-11T23:59:59Z'); // 6,00 / 20 dias = 0,30
  assert.deepEqual([critical.maxPriority, critical.rounds], [16, [9, 13, 17]]);
  assert.equal(q(NaN, null).maxPriority, 40);
});
```

  Acrescentar, com fixtures mínimas:
  - `'mesmo dia vence volume'`: A com 1 post de mesmo dia entra; B com 10 posts de evento futuro e nenhum de mesmo dia, não.
  - `'manual, novo e exclusão'`: `priority: true` em primeiro, novo em segundo; ausentes: `priority: false`, desativado, restrito e antigo sem post de mesmo dia.
  - `'novos ocupam no máximo 20% das vagas'`: 10 vagas, 5 novos e 12 perfis com post de mesmo dia dão 2 novos e 8 dos outros; `leftOut` tem 7 nomes. Com só 3 perfis de mesmo dia, os 5 novos entram.
  - `'evento de madrugada em UTC conta no dia de Maceió'`: post às `2026-12-24T01:00Z` com evento em `2026-12-23` é de mesmo dia.
  - `'quem não foi lido hoje entra na rodada seguinte'`: não prioritário com `checkedAt` de ontem entra às 11h; lido às 9h, não entra às 11h.
  - `'restrito volta após 7 dias'`: lido há 6 dias fica fora; há 7 dias, entra.
  - `'perfil atrasado não alarga a janela dos outros'`: janelas de 2h e 5 dias geram dois grupos, com limites 3 e 5; 26 perfis de mesma idade geram grupos de 25 e 1.

- [ ] **Step 2: Rodar e ver falhar:** `node --test scripts/tests/fetch/test-collection-plan.mjs`
- [ ] **Step 3: Implementar as funções e marcar os três restritos.** Data e hora locais por `Intl.DateTimeFormat` com `timeZone: 'America/Maceio'`.
- [ ] **Step 4: Rodar de novo e também** `npm run test:sync`. Esperado: tudo passa.
- [ ] **Step 5: Commit:** `[feat]: planejador de rodadas e perfis prioritários`

---

### Task 3: Actor de posts em duas etapas

**Files:**
- Create: `scripts/lib/post-scraper.js`
- Modify: `scripts/lib/apify-client.js` (`defaultMaxItems`, `runSignature`)
- Test: `scripts/tests/fetch/test-post-scraper.mjs` (registrar em `fetch`), `test-apify-client.mjs`

**Interfaces:**
- Consumes: `runActor`, `postShortcode` (`curated-posts.js`), `normalizeVenueKey` (`venues.mjs`).
- Produces:
  - `DEFAULT_POST_ACTOR_ID = 'apify~instagram-post-scraper'`
  - `detectionInput({ usernames, since, limit })` e `detailsInput(urls)`
  - `attributeProfile(item, profiles): Profile`
  - `collectRound({ token, actorId, usernames, since, limit, profiles, cache, geminiAvailable, runActorImpl = runActor }): Promise<{ posts: { item, profile }[], known: number, rows: number, detailed: number, costUsd: number, failedPosts: { username, postedAt }[] }>`

**Regras**
- *Conhecido:* id no cache, exceto `pending-gemini` quando `geminiAvailable`.
- *Detalhar:* todo post novo (mudança feita após o teste pago; ver o desenho). O resultado substitui o item básico pelo id.
- *Autoria:* autor monitorado; senão, único perfil cujo `name`, `defaultLocation` ou `username` coincida com `locationName`; senão, único monitorado em `mentions` ou nas @menções da legenda; senão, perfil do autor com `category: 'SHOW'`, `defaultLocation: ownerFullName || ownerUsername` e `defaultAddress: 'Maceió - AL'`, como já faz o modo de post avulso.
- *Falha no detalhe:* lista em `failedPosts`, não em `posts`. Sem autoria conhecida, a falha vale para todos os `usernames` do lote.
- Erro na detecção é propagado; erro no detalhe não derruba os posts que não dependem dele.

- [ ] **Step 1: Escrever os testes**

```js
test('entrada da detecção pula fixados e usa o modo básico', () => {
  assert.deepEqual(detectionInput({ usernames: ['a'], since: '2026-12-23T11:45:00.000Z', limit: 3 }), {
    username: ['a'], resultsLimit: 3, onlyPostsNewerThan: '2026-12-23T11:45:00.000Z',
    skipPinnedPosts: true, dataDetailLevel: 'basicData',
  });
  assert.deepEqual(detailsInput(['https://www.instagram.com/p/X/']), {
    username: ['https://www.instagram.com/p/X/'], dataDetailLevel: 'detailedData',
  });
});
```

  Com `runActorImpl` falso que registra as entradas:
  - `'conhecido não gera segunda chamada'`: um Sidecar em cache; 1 chamada, `known: 1`, `posts: []`.
  - `'imagem nova de monitorado segue sem detalhe'`: 1 chamada, 1 post.
  - `'carrossel e colaboração são detalhados numa só chamada'`: 2 chamadas; a segunda tem as duas URLs; `posts[].item.childPosts` vem do detalhe; `costUsd` = linhas básicas × 0,0015 + detalhadas × 0,0023.
  - `'pending-gemini volta quando há chave'` e o inverso sem chave.
  - `'linha de erro conta no custo e não vira post'`: `{ error: 'no_items' }`.
  - `'detalhe ausente vira falha com data do post'` e `'erro na chamada de detalhe preserva os demais'`.
  - `'colaboração'`: local `REX BAR` associa a `rexjazzbar`; uma menção única associa; duas menções monitoradas usam o autor; nenhuma também.

  Em `test-apify-client.mjs`: `defaultMaxItems({ username: ['a','b'], resultsLimit: 3 }) === 6`; sem `resultsLimit`, `defaultMaxItems({ username: ['u1','u2'] }) === 2`; dois lotes com `username` diferentes não reaproveitam o mesmo run.

- [ ] **Step 2: Rodar e ver falhar:** `node --test scripts/tests/fetch/test-post-scraper.mjs scripts/tests/fetch/test-apify-client.mjs`
- [ ] **Step 3: Implementar.** `runSignature` passa a incluir `username`, `skipPinnedPosts` e `dataDetailLevel`; o comportamento com `directUrls` não muda.
- [ ] **Step 4: Rodar de novo.** Esperado: todos passam.
- [ ] **Step 5: Commit:** `[feat]: coleta em duas etapas com o actor de posts`

---

### Task 4: CLI do planejador

**Files:**
- Create: `scripts/ingest/plan-round.mjs`
- Delete: `scripts/ingest/profile-chunks.mjs`
- Test: `scripts/tests/fetch/test-plan-round.mjs`; registrar em `fetch`

**Interfaces:**
- Consumes: Tarefas 1 e 2.
- Produces:
  - `buildRoundPlan({ profiles, cache, events, state, now, origin, budget: { usageUsd, limitUsd, cycleEnd, stopRatio }, since = null }): { shouldRun: boolean, round: string|null, dayPlan: DayPlan|null, chunks: { profiles, since, limit }[], priorityChanges: { entered: { username, reason }[], left: string[], leftOut: string[] } }`
  - CLI `--origin`, `--since`, `--out FILE`, `--github-output`. Lê `APIFY_USAGE_USD`, `APIFY_LIMIT_USD`, `APIFY_CYCLE_END`, `APIFY_BUDGET_STOP_RATIO` e `APIFY_PROFILE_CHUNK_SIZE`. Grava o plano em `--out` e `should_run` e `chunks` em `$GITHUB_OUTPUT`.

`dayPlan` só é criado quando o estado não tem plano de hoje; nas outras rodadas, reaproveita. `since` explícito exige `origin: 'manual'`, inclui todos os ativos não restritos e valida com `resolveCollectionWindow`.

- [ ] **Step 1: Escrever os testes**
  - `'primeira rodada cria o plano e inclui todos'`: 3 perfis, 1 prioritário; os 3 nos lotes; `dayPlan.date` é hoje.
  - `'rodada seguinte usa só o prioritário e mantém o plano'`.
  - `'9h perdida: 11h cria o plano e inclui todos'`.
  - `'rodada concluída não coleta'`: `shouldRun: false`, `chunks: []`.
  - `'manual antes das 9h coleta sem marcar rodada'`: `shouldRun: true`, `round: null`.
  - `'mudanças de prioridade'`: ontem `['a','b']`, hoje `['b','c']`; entrou `c` com motivo, saiu `a`.
  - `'sem cota, avisa quem ficou de fora'`: 1 vaga e 2 qualificados; `leftOut` tem o segundo.
  - `'since manual cobre todos e recusa valor inválido'`.
- [ ] **Step 2: Rodar e ver falhar:** `node --test scripts/tests/fetch/test-plan-round.mjs`
- [ ] **Step 3: Implementar**, com `main()` só quando executado diretamente, como em `apify-budget-check.mjs`. Apagar `profile-chunks.mjs`.
- [ ] **Step 4: Rodar os testes e uma prévia local, que não usa a Apify:**
  `node scripts/ingest/plan-round.mjs --origin manual`. Sem uso informado, esperado: no máximo 40% dos ativos, com `rexjazzbar` e `artepajucara` entre os selecionados.
- [ ] **Step 5: Commit:** `[feat]: CLI do planejador de rodadas`

---

### Task 5: Pipeline e merge

**Files:**
- Modify: `scripts/ingest/instagram-pipeline.js`, `scripts/ingest/merge-chunks.mjs`, `scripts/lib/chunk.js`
- Test: `scripts/tests/fetch/test-round-pipeline.mjs` (registrar em `fetch`), `test-chunk.mjs`

**Interfaces:**
- Consumes: `collectRound` (3), `advanceState` (1), plano gravado por `plan-round.mjs` (4).
- Produces:
  - Opção `--detect` do pipeline (`runPipeline({ detect: true, runActorImpl? })`). Exige `--profiles`, `--since` e `--chunk-out`; usa `--limit` e `APIFY_POST_ACTOR_ID`.
  - `<chunk>/report.json` no formato `ChunkReport`.
  - Campos novos no cache: `postedAt: ISO|null` e `sameDay: boolean`.
  - `summarizeReports(reports, plan): string` em `chunk.js`, em Markdown.
  - `merge-chunks.mjs --round-plan FILE [--state FILE]`.

**Regras**
- Com `--detect`, `collectRound` substitui a chamada única e `groupItemsByProfile`; cada post segue por `processPost` como hoje. Sem a opção, nada muda.
- `failedPosts` soma as falhas de detalhe e os posts que terminam em `error`, `pending-gemini` ou exceção.
- `report.json` começa com `ok: false` e só recebe `ok: true` ao fim. Assim, um job interrompido não avança a janela.
- O merge avança o estado depois de gravar eventos e cache. Sem `--round-plan`, não toca no estado. Em `--dry-run`, não grava nada.
- Um perfil que atinge o limite de posts gera aviso no log, porque pode haver posts além dele.

- [ ] **Step 1: Escrever os testes**
  - `'modo detect grava eventos, cache e relatório'`: uma imagem com data, hora e título na legenda; `ok: true`, `fresh: 1`, `sameDay: true` e `postedAt` igual ao do item.
  - `'perfil sem linha conta como lido'`: actor devolve `[]`; `ok: true` com o perfil em `usernames`.
  - `'falha na detecção deixa ok: false'`: actor lança erro; o relatório existe e a execução rejeita.
  - `'sem Gemini, o carrossel fica pendente e segura a janela'`: aparece em `failedPosts`.
  - `'merge avança o estado só dos lotes concluídos'`: roda o script em diretório temporário, com dois relatórios.
  - `'mesma colaboração em dois lotes gera um evento'`: dois `events.json` com o mesmo id resultam em um.
  - `'resumo'`: contém consultas, novos, já vistos, detalhados, custo, atraso mediano, mudanças de prioridade e aviso com os qualificados fora da cota.

  Os testes usam `mkdtemp`, `--images-out` temporário e nenhum acesso à rede. Para o merge, aceitar `--events FILE`, `--cache FILE` e `--images-dir DIR`, com os caminhos atuais como padrão.

- [ ] **Step 2: Rodar e ver falhar:** `node --test scripts/tests/fetch/test-round-pipeline.mjs scripts/tests/fetch/test-chunk.mjs`
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** `npm run test:fetch` e `npm run test:sync`. Esperado: tudo passa.
- [ ] **Step 5: Teste real, com até US$ 0,03.** Consome a Apify e valida o que o teste anterior não cobriu: detalhe por URL de post. Escolher 5 perfis recentes, incluindo `artepajucara` e `rexjazzbar`:

```bash
npm run fetch:instagram -- --detect --profiles artepajucara,rexjazzbar,kanoa_bar,botecolugarnenhum,confraria_do_rei_ --since "1 day" --limit 2 --chunk-out /tmp/coleta-teste --dry-run
```

  Usar um diretório temporário da sessão no lugar de `/tmp/coleta-teste`. Esperado: carrosséis com mais de um slide e colaborações associadas corretamente. Se o detalhe por URL vier sem slides, parar e avisar o Marcelo antes de seguir.

- [ ] **Step 6: Commit:** `[feat]: modo de rodada no pipeline e estado no merge`

---

### Task 6: Workflows e gatilho

**Files:**
- Modify: `.github/workflows/fetch-instagram.yml`, `.github/workflows/sync-profiles.yml`
- Create: `scripts/apps-script/disparo-coleta.gs`
- Test: `scripts/tests/fetch/test-round-workflow.mjs`; registrar em `fetch`

**Interfaces:**
- Consumes: CLI da Tarefa 4; `--detect` e `--round-plan` da Tarefa 5.

**`fetch-instagram.yml`**
- Cron `25 12-23 * * *` (9h25 a 20h25 em Maceió). Novo input `origin`: `manual` (padrão) ou `trigger`. Em `schedule`, a origem é `schedule`.
- Em `prepare`, depois do orçamento, `plan-round.mjs` roda antes de instalar dependências. Instalação e testes só acontecem com `should_run == 'true'`.
- `fetch`, `curated` e `merge` exigem `should_fetch != 'false'` e `should_run == 'true'`.
- A matriz usa os objetos de `chunks`: `--detect --profiles --since --limit`. Usa `env` para os valores, sem interpolar inputs no shell. `APIFY_POSTS_NEWER_THAN` sai do job.
- O plano segue como artefato até o `merge`, que escreve o resumo em `$GITHUB_STEP_SUMMARY` e adiciona `scripts/ingest/collection-state.json` ao commit.
- O input `sync_profiles` continua funcionando e roda antes do planejador.
- `APIFY_POST_ACTOR_ID: ${{ vars.APIFY_POST_ACTOR_ID || 'apify~instagram-post-scraper' }}`. O job `curated` mantém `APIFY_ACTOR_ID`.

**`sync-profiles.yml`:** cron `40 */3 * * *`.

**`disparo-coleta.gs`**
- `instalarGatilho()`: remove gatilhos anteriores da própria função e cria um a cada 10 minutos. O `nearMinute` do Apps Script varia 15 minutos, por isso não serve.
- `verificarRodada()`: em `America/Maceio`, se a hora está em `[9,11,13,15,17,19]`, o minuto é menor que 20 e `ULTIMA_RODADA` é outra, chama `POST /repos/celosauro/agenda.maceio.br/actions/workflows/fetch-instagram.yml/dispatches` com `{ ref: 'main', inputs: { origin: 'trigger' } }`. Confirmar dono e repositório com `gh repo view`. Só grava `ULTIMA_RODADA` com resposta 2xx; outra resposta lança erro sem mostrar o token.
- `GITHUB_TOKEN` vem de `PropertiesService.getScriptProperties()`.

- [ ] **Step 1: Escrever o teste**, lendo os arquivos como texto: crons, `origin`, `should_run` nos três jobs, `collection-state.json` no `git add`, ausência de `profile-chunks.mjs`, seis horários no `.gs` iguais a `FULL_ROUNDS` e nenhum texto `ghp_` ou `github_pat_`.
- [ ] **Step 2: Rodar e ver falhar:** `node --test scripts/tests/fetch/test-round-workflow.mjs`
- [ ] **Step 3: Alterar os workflows e criar o script.**
- [ ] **Step 4: Rodar de novo.** Esperado: passa.
- [ ] **Step 5: Commit:** `[feat]: rodadas pontuais por gatilho e reserva no GitHub`

---

### Task 7: Documentação, validação e ativação

**Files:**
- Create: `docs/COLETA_RODADAS.md`
- Modify: `docs/APIFY_SETUP.md`, `docs/GOOGLE_SHEETS_SETUP.md`, `README.md`, `CLAUDE.md`, `scripts/AGENTS.md`, `.env.example`

- [ ] **Step 1: Documentar.** `COLETA_RODADAS.md` cobre rodadas, prioridade e campo `priority`, cota, leitura do resumo, coleta manual, reversão e o passo a passo do gatilho: token fine-grained só neste repositório, com **Actions: Read and write**, validade e data para renovar, propriedade `GITHUB_TOKEN`, `instalarGatilho()` e como revogar. Nos demais, corrigir a cadência de 6h, a janela de 375 minutos, `profile-chunks.mjs` e o plano: US$ 19, não US$ 5.
- [ ] **Step 2: Rodar** `npm run validate`. Esperado: verde.
- [ ] **Step 3: Commit:** `[docs]: rodadas da coleta e gatilho da planilha`
- [ ] **Step 4: Pedir ao Marcelo autorização** para enviar a branch e abrir a PR. Título: `[feat]: coleta rápida para eventos do mesmo dia`.
- [ ] **Step 5: Depois do merge, rodar uma coleta manual em `dry_run`** e conferir plano, lotes e resumo. Ela consome cerca de US$ 0,15 a US$ 0,20 na primeira rodada.
- [ ] **Step 6: O Marcelo cria o token e instala o gatilho.** Conferir a rodada seguinte: origem `trigger`, estado no commit e deploy concluído. Repetir o disparo e confirmar que termina sem chamar a Apify.
- [ ] **Step 7: Após 7 dias, comparar com o desenho:** atraso mediano de até 1h30 nos prioritários, gasto médio dentro da cota e nenhum intervalo descoberto.
