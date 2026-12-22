# Coleta com custo fixo: plano de ajuste

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Coletar pelo menos 80% dos posts de mesmo dia em até 3h, com gasto previsto de US$ 0,50 por dia.

**Architecture:** Ajuste sobre a branch `feat/coleta-mesmo-dia`, já implementada. Muda o planejador (cota com valor fixo, cinco rodadas, duas leituras dos demais) e os horários do gatilho. Coleta em duas etapas, estado e merge ficam como estão.

**Tech Stack:** Node 22 ESM, `node --test`, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-22-coleta-mesmo-dia-design.md`

**Status:** aprovado pelo Marcelo em 22/12/2026.

## Global Constraints

- Cota diária máxima: US$ 0,50. Orçamento padrão do ciclo: US$ 15,50.
- Nenhuma sobra pode elevar a cota acima de US$ 0,50.
- Rodadas: 9, 12, 15, 18 e 21h em `America/Maceio`. Prioritários em todas; demais perfis ativos só às 12h e às 15h.
- As duas leituras diárias não são cortadas pela cota.
- Nenhuma chamada paga durante a implementação.
- Qualquer decisão que aumente o custo previsto para a execução e volta ao Marcelo.

## Review Focus

- Rodada das 21h com gatilho falho: o cron de reserva roda às 21h25 e 22h25, já no dia seguinte em UTC (Tarefa 2).
- Leitura das 12h perdida: o perfil entra às 15h, com a janela desde a última leitura (Tarefa 2).
- Leitura das 15h perdida: o perfil entra às 18h (Tarefa 2).
- Zero prioritários às 9h: não há lote e a Apify não é chamada (Tarefa 2).
- Uso acima do orçamento: zero prioritários, nunca número negativo; as duas leituras continuam (Tarefa 1).
- Uso desconhecido: vale US$ 0,50, não 40% dos perfis (Tarefa 1).
- Variável vazia ou inválida: usa US$ 15,50 (Tarefa 1).

---

### Task 1: Orçamento fixo

**Files:**
- Modify: `scripts/lib/collection-plan.mjs`, `scripts/lib/chunk.js`, `scripts/ingest/plan-round.mjs`, `.github/workflows/fetch-instagram.yml`, `.env.example`
- Test: `scripts/tests/fetch/test-collection-plan.mjs`, `scripts/tests/fetch/test-chunk.mjs`, `scripts/tests/fetch/test-round-workflow.mjs`

**Interfaces:**
- Produces: `FULL_ROUNDS = [9, 12, 15, 18, 21]`, `DAILY_READ_HOURS = [12, 15]`, `DAILY_BUDGET_USD = 0.50`, `CYCLE_BUDGET_USD = 15.5`, `DETAILS_RESERVE_USD = 0.0012`; `planQuota({ usageUsd, limitUsd, cycleEnd, now, activeProfiles, stopRatio, cycleBudgetUsd }) → { quotaUsd, maxPriority, rounds, overBudget }`, com `rounds` sempre igual a `FULL_ROUNDS`. `overBudget` é verdadeiro quando base e reserva passam da cota, e segue em `dayPlan`. `REDUCED_ROUNDS` e `MIN_PRIORITY_FULL_ROUNDS` saem.

- [ ] **Step 1: Escrever os testes**, com 100 perfis, limite 19 e 30 dias restantes, salvo indicação:
  - uso 0 → `quotaUsd === 0.5`, `maxPriority === 17`;
  - limite 100 → continua 0.5 e 17;
  - uso 6, 20 dias → `quotaUsd` 0.475 e `maxPriority === 12`;
  - uso 14.9 → `maxPriority === 0` e `overBudget === true`;
  - uso `NaN` → 0.5 e 17;
  - `cycleBudgetUsd: 50` → a cota nunca passa de 0.5; com uso 17 e 1 dia restante, `quotaUsd` 0.10 (limite de 17,10);
  - `cycleBudgetUsd` `NaN`, 0 ou negativo → usa 15.5;
  - 105 perfis → 13; 110 → 8; 120 perfis → 0 e `overBudget === true`;
  - `summarizeReports` com `dayPlan.overBudget` → o resumo traz "As duas leituras diárias passam da cota do dia".
- [ ] **Step 2: Rodar e ver falhar:** `node --test scripts/tests/fetch/test-collection-plan.mjs scripts/tests/fetch/test-chunk.mjs`
- [ ] **Step 3: Implementar.** `cota = min(0.5, max(0, (min(cycleBudgetUsd, stopRatio × limitUsd) − usageUsd) / dias))`; vagas = `(cota − (2 × 0.0015 + 0.0012) × perfis) / (0.0015 × 3)`, em que 3 é o número de rodadas fora de `DAILY_READ_HOURS`.
- [ ] **Step 4: Ligar a configuração.** `plan-round.mjs` lê `APIFY_CYCLE_BUDGET_USD`; o workflow passa `${{ vars.APIFY_CYCLE_BUDGET_USD || '15.5' }}`; o teste do workflow confere o valor padrão.
- [ ] **Step 5: Rodar** os dois arquivos do Step 2. Esperado: passam.
- [ ] **Step 6: Commit:** `[feat]: orçamento fixo na cota da coleta`

### Task 2: Cinco rodadas e duas leituras dos demais perfis

**Files:**
- Modify: `scripts/lib/collection-plan.mjs`, `scripts/apps-script/disparo-coleta.gs`, `.github/workflows/fetch-instagram.yml`
- Test: `scripts/tests/fetch/test-collection-plan.mjs`, `scripts/tests/fetch/test-plan-round.mjs`, `scripts/tests/fetch/test-round-workflow.mjs`

**Interfaces:**
- Consumes: `FULL_ROUNDS` e `DAILY_READ_HOURS` da Tarefa 1.
- Produces: `selectRoundProfiles({ profiles, state, dayPlan, now })` mantém a assinatura. Um perfil não prioritário é devido quando `checkedAt` é anterior ao último horário de `DAILY_READ_HOURS` já alcançado hoje.

- [ ] **Step 1: Escrever os testes:**
  - às 12h e às 15h, todos os perfis ativos;
  - às 9h, 18h e 21h, só prioritários, quando as leituras anteriores deram certo;
  - perfil que falhou às 12h entra às 15h, com `since` na última leitura menos 15 minutos;
  - perfil que falhou às 15h entra às 18h;
  - `buildRoundPlan` às 9h sem prioritários → `shouldRun === false` e `chunks` vazio;
  - restrito continua uma vez por semana, a partir das 12h;
  - não prioritário lido ontem às 15h → às 12h, `since` às 14h45 de ontem e `limit === 5`;
  - `RODADAS` do `.gs` igual a `FULL_ROUNDS`;
  - cron `25 0,1,12-23 * * *`, e `resolveRound` às 21h25 e às 22h25 de Maceió devolve a rodada das 21h do mesmo dia local.
- [ ] **Step 2: Rodar e ver falhar:** `npm run test:fetch`
- [ ] **Step 3: Implementar** com a hora local de `now` e trocar os horários no `.gs` e o cron de reserva.
- [ ] **Step 4: Rodar** `npm run test:fetch`. Esperado: passa.
- [ ] **Step 5: Commit:** `[feat]: rodadas de 3 em 3 horas e demais perfis às 12h e 15h`

### Task 3: Documentação e validação

**Files:**
- Modify: `docs/COLETA_RODADAS.md`, `docs/APIFY_SETUP.md` e os demais documentos que citem a cota, as seis ou três rodadas ou a leitura única das 9h (localizar com `grep`)

- [ ] **Step 1: Atualizar** horários, fórmula, `APIFY_CYCLE_BUDGET_USD` e o que acontece quando a lista cresce. Retirar a frase de que aumentar o limite na Apify libera vagas.
- [ ] **Step 2: Rodar** `npm run validate`. Esperado: verde.
- [ ] **Step 3: Conferir conflito com `origin/main`** antes de qualquer envio.
- [ ] **Step 4: Commit:** `[docs]: coleta com custo fixo`
- [ ] **Step 5: Pedir autorização ao Marcelo** para enviar a branch, abrir a PR e criar no GitHub a variável `APIFY_CYCLE_BUDGET_USD=17.1`, válida só até 11/01.
- [ ] **Step 6: Em 12/01, apagar a variável**, para voltar aos US$ 15,50.
- [ ] **Step 7: Em 19/01, medir** pelo cache real, com `postedAt` e `processedAt`: gasto por dia e percentual de posts de mesmo dia coletados em até 3h. Abaixo de 80%, levar ao Marcelo as opções com preço; não aumentar o gasto por conta própria.
