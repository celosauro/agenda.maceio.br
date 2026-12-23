import assert from 'node:assert/strict';
import test from 'node:test';

import { advanceState, normalizeState, windowStart } from '../../lib/collection-state.mjs';

const now = new Date('2026-12-23T14:00:00Z');
const base = {
  usernames: ['a'],
  startedAt: '2026-12-23T14:00:00.000Z',
  since: '2026-12-22T14:00:00.000Z',
  ok: true,
  failedUrls: [],
  retriedUrls: [],
};
const profile = (iso) => ({ checkedAt: iso });

test('estado ausente ou inválido vira estado vazio', () => {
  for (const raw of [null, undefined, [], 'x', { profiles: 3 }]) {
    assert.deepEqual(normalizeState(raw), {
      version: 1,
      lastRound: null,
      dayPlan: null,
      profiles: {},
      retries: {},
    });
  }
});

test('perfil com data inválida é descartado sem perder os demais', () => {
  const state = normalizeState({
    profiles: { ruim: { checkedAt: 'x' }, bom: profile('2026-12-23T12:00:00.000Z') },
  });
  assert.deepEqual(Object.keys(state.profiles), ['bom']);
});

test('perfil sem histórico busca 24h; com histórico desconta 15 min', () => {
  const state = normalizeState({ profiles: { a: profile('2026-12-23T12:00:00.000Z') } });
  assert.equal(windowStart(state, 'a', now).toISOString(), '2026-12-23T11:45:00.000Z');
  assert.equal(windowStart(state, 'novo', now).toISOString(), '2026-12-22T14:00:00.000Z');
});

test('janela nunca passa de 7 dias', () => {
  const state = normalizeState({ profiles: { a: profile('2026-11-01T00:00:00.000Z') } });
  assert.equal(windowStart(state, 'a', now).toISOString(), '2026-12-16T14:00:00.000Z');
});

test('lote com sucesso avança; lote com falha mantém o ponto anterior', () => {
  const state = normalizeState({ profiles: { b: profile('2026-12-23T10:00:00.000Z') } });
  const next = advanceState(state, {
    round: '2026-12-23T11',
    dayPlan: null,
    reports: [base, { ...base, usernames: ['b'], ok: false }],
  });

  assert.equal(next.profiles.a.checkedAt, base.startedAt);
  assert.equal(next.profiles.b.checkedAt, '2026-12-23T10:00:00.000Z');
  assert.equal(next.lastRound, '2026-12-23T11');
  assert.equal(state.lastRound, null, 'não muta a entrada');
});

test('post com falha é tentado por 48h a partir da primeira falha', () => {
  const url = 'https://www.instagram.com/p/X/';
  const fail = (state, startedAt) =>
    advanceState(state, {
      reports: [{ ...base, startedAt, since: '2026-12-20T00:00:00.000Z', failedUrls: [url], retriedUrls: [url] }],
    });

  const first = fail(normalizeState(null), '2026-12-23T14:00:00.000Z');
  assert.equal(first.profiles.a.checkedAt, '2026-12-23T14:00:00.000Z', 'a janela avança');
  const second = fail(first, '2026-12-24T14:00:00.000Z');
  assert.deepEqual(second.retries, { [url]: '2026-12-23T14:00:00.000Z' });
  assert.deepEqual(fail(second, '2026-12-25T14:30:00.000Z').retries, {});
});

test('nova tentativa bem-sucedida sai da lista; a de lote com falha fica', () => {
  const state = normalizeState({ retries: { u: '2026-12-23T12:00:00.000Z', ruim: 'x' } });
  assert.deepEqual(Object.keys(state.retries), ['u']);
  const run = (ok) => advanceState(state, { reports: [{ ...base, ok, retriedUrls: ['u'] }] }).retries;
  assert.deepEqual(Object.keys(run(true)), []);
  assert.deepEqual(Object.keys(run(false)), ['u']);
});

test('busca que começa depois da última leitura não avança o perfil', () => {
  const state = normalizeState({ profiles: { a: profile('2026-12-22T20:00:00.000Z') } });
  const run = (from, since) => advanceState(from, { reports: [{ ...base, since }] }).profiles.a;

  assert.equal(run(state, '2026-12-23T12:00:00.000Z').checkedAt, '2026-12-22T20:00:00.000Z');
  assert.equal(run(state, '2026-12-22T19:45:00.000Z').checkedAt, base.startedAt);
  assert.equal(run(normalizeState(null), '2026-12-23T12:00:00.000Z'), undefined);
});

test('perfil parado há mais de 7 dias volta a avançar', () => {
  const state = normalizeState({ profiles: { a: profile('2026-11-01T00:00:00.000Z') } });
  const next = advanceState(state, { reports: [{ ...base, since: '2026-12-16T13:59:00.000Z' }] });
  assert.equal(next.profiles.a.checkedAt, base.startedAt);
});

test('sem nenhum lote concluído, a rodada continua devida', () => {
  const next = advanceState(normalizeState(null), {
    round: '2026-12-23T11',
    dayPlan: null,
    reports: [{ ...base, ok: false }],
  });
  assert.equal(next.lastRound, null);
});

test('plano do dia é gravado e, quando nulo, preservado', () => {
  const dayPlan = { date: '2026-12-23', rounds: [9], priority: ['a'], frequent: ['a', 'b'], quotaUsd: 0.5, overBudget: true };
  const first = advanceState(normalizeState(null), { round: null, dayPlan, reports: [base] });
  const second = advanceState(first, { round: null, dayPlan: null, reports: [base] });
  assert.deepEqual(second.dayPlan, dayPlan);
  assert.deepEqual(normalizeState(second).dayPlan, dayPlan);

  // Plano gravado pela versão anterior: sem a lista, todos são lidos 2 vezes.
  const { frequent: _frequent, ...old } = dayPlan;
  assert.equal(normalizeState({ dayPlan: old }).dayPlan.frequent, null);
});
