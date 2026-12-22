import assert from 'node:assert/strict';
import test from 'node:test';

import { advanceState, normalizeState, windowStart } from '../../lib/collection-state.mjs';

const now = new Date('2026-12-23T14:00:00Z');
const base = {
  usernames: ['a'],
  startedAt: '2026-12-23T14:00:00.000Z',
  ok: true,
  failedPosts: [],
};
const profile = (iso) => ({ checkedAt: iso, since: iso });

test('estado ausente ou inválido vira estado vazio', () => {
  for (const raw of [null, undefined, [], 'x', { profiles: 3 }]) {
    assert.deepEqual(normalizeState(raw), {
      version: 1,
      lastRound: null,
      dayPlan: null,
      profiles: {},
    });
  }
});

test('perfil com data inválida é descartado sem perder os demais', () => {
  const state = normalizeState({
    profiles: { ruim: { checkedAt: 'x', since: null }, bom: profile('2026-12-23T12:00:00.000Z') },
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

  assert.equal(next.profiles.a.since, base.startedAt);
  assert.equal(next.profiles.b.since, '2026-12-23T10:00:00.000Z');
  assert.equal(next.lastRound, '2026-12-23T11');
  assert.equal(state.lastRound, null, 'não muta a entrada');
});

test('post com falha segura a janela por até 48h', () => {
  const run = (postedAt) =>
    advanceState(normalizeState(null), {
      round: null,
      dayPlan: null,
      reports: [{ ...base, failedPosts: [{ username: 'a', postedAt }] }],
    }).profiles.a;

  assert.equal(run('2026-12-23T13:00:00.000Z').since, '2026-12-23T13:00:00.000Z');
  assert.equal(run('2026-12-23T13:00:00.000Z').checkedAt, base.startedAt);
  assert.equal(run('2026-12-20T13:00:00.000Z').since, base.startedAt);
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
  const dayPlan = { date: '2026-12-23', rounds: [9], priority: ['a'], quotaUsd: 0.5 };
  const first = advanceState(normalizeState(null), { round: null, dayPlan, reports: [base] });
  const second = advanceState(first, { round: null, dayPlan: null, reports: [base] });
  assert.deepEqual(second.dayPlan, dayPlan);
});
