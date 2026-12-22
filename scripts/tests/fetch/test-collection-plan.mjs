import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeState } from '../../lib/collection-state.mjs';
import {
  FULL_ROUNDS,
  groupByWindow,
  planQuota,
  postedAtFromMediaId,
  resolveRound,
  selectPriority,
  selectRoundProfiles,
} from '../../lib/collection-plan.mjs';

const at = (hm, day = '2026-12-23') => new Date(`${day}T${hm}:00-03:00`);
const iso = (hm, day) => at(hm, day).toISOString();
const empty = normalizeState(null);
const read = (time) => ({ checkedAt: time, since: time });

const mediaId = (time) => String((BigInt(Date.parse(time)) - 1314220021721n) << 23n);

/** Posts de um perfil no formato novo do cache. */
function posts(username, { same = 0, event = 0, plain = 0 }, postedAt = '2026-12-20T15:00:00.000Z') {
  const kinds = [
    ...Array(same).fill([true, true]),
    ...Array(event).fill([false, true]),
    ...Array(plain).fill([false, false]),
  ];
  return Object.fromEntries(
    kinds.map(([sameDay, hasEvent], index) => [
      `${username}-${index}`,
      { username, postedAt, sameDay, eventIds: hasEvent ? [`ig-${username}-${index}-0`] : [] },
    ]),
  );
}

const pick = (input) =>
  selectPriority({ events: [], cache: {}, now: at('09:00'), maxPriority: 100, ...input });
const names = (result) => result.selected.map((entry) => entry.username);

test('rodada devida respeita horário, conclusão e espera da reserva', () => {
  const r = (hm, origin = 'trigger', state = empty) => resolveRound({ state, now: at(hm), origin });

  assert.deepEqual(FULL_ROUNDS, [9, 11, 13, 15, 17, 19]);
  assert.equal(r('08:59'), null);
  assert.equal(r('09:00'), '2026-12-23T09');
  assert.equal(r('11:01'), '2026-12-23T11');
  assert.equal(r('11:10', 'schedule'), null);
  assert.equal(r('11:20', 'schedule'), '2026-12-23T11');
  assert.equal(r('12:50', 'trigger', { ...empty, lastRound: '2026-12-23T11' }), null);
  assert.equal(r('12:50', 'manual', { ...empty, lastRound: '2026-12-23T11' }), '2026-12-23T11');
  assert.equal(r('15:30'), '2026-12-23T15');
});

test('plano reduzido usa 9h, 13h e 17h só no próprio dia', () => {
  const dayPlan = { date: '2026-12-23', rounds: [9, 13, 17], priority: [], quotaUsd: 0.2 };
  const r = (plan) =>
    resolveRound({ state: { ...empty, dayPlan: plan }, now: at('11:30'), origin: 'trigger' });

  assert.equal(r(dayPlan), '2026-12-23T09');
  assert.equal(r({ ...dayPlan, date: '2026-12-22' }), '2026-12-23T11');
  // A rodada das 11h já foi feita antes de o plano cortar para três.
  assert.equal(
    resolveRound({
      state: { ...empty, dayPlan, lastRound: '2026-12-23T11' }, now: at('12:00'), origin: 'trigger',
    }),
    null,
  );
});

test('cota: cresce com o limite, cai com mais perfis e corta rodadas no aperto', () => {
  const q = (usageUsd, cycleEnd, extra = {}) => {
    const plan = planQuota({
      usageUsd, limitUsd: 19, cycleEnd, now: at('09:00'), activeProfiles: 100, ...extra,
    });
    return [plan.maxPriority, plan.rounds.length];
  };
  const full = '2027-01-20T23:59:59Z';
  const current = '2027-01-11T23:59:59Z';

  assert.deepEqual(q(0, full), [45, 6]);
  assert.deepEqual(q(0, full, { activeProfiles: 200 }), [29, 3]);
  assert.deepEqual(q(0, full, { activeProfiles: 200, limitUsd: 37 }), [86, 6]);
  assert.deepEqual(q(8.1, current), [26, 6]);
  assert.deepEqual(q(11.1, current), [16, 3]);
  assert.deepEqual(q(17.1, current), [0, 3]);
  assert.deepEqual(q(NaN, null), [40, 6]);
});

test('lista pequena não reduz rodadas nem passa do total de ativos', () => {
  const plan = planQuota({
    usageUsd: 0, limitUsd: 19, cycleEnd: '2027-01-20T23:59:59Z', now: at('09:00'), activeProfiles: 5,
  });
  assert.equal(plan.maxPriority, 5);
  assert.equal(plan.rounds.length, 6);
});

test('data do post vem do id do Instagram', () => {
  const time = '2026-12-23T14:30:00.000Z';
  assert.equal(postedAtFromMediaId(mediaId(time)).toISOString(), time);
  assert.equal(postedAtFromMediaId('abc'), null);
});

test('mesmo dia vence volume', () => {
  const result = pick({
    profiles: [{ username: 'b' }, { username: 'a' }],
    cache: { ...posts('a', { same: 1 }), ...posts('b', { event: 10 }) },
  });
  assert.deepEqual(result.selected, [{ username: 'a', reason: 'mesmo dia' }]);
  assert.deepEqual(result.leftOut, []);
});

test('desempate: posts com evento, total de posts e ordem alfabética', () => {
  const result = pick({
    profiles: ['d', 'c', 'b', 'a'].map((username) => ({ username })),
    cache: {
      ...posts('a', { same: 1 }),
      ...posts('b', { same: 1 }),
      ...posts('c', { same: 1, plain: 2 }),
      ...posts('d', { same: 1, event: 1 }),
    },
  });
  assert.deepEqual(names(result), ['d', 'c', 'a', 'b']);
});

test('manual, novo e exclusão', () => {
  const result = pick({
    profiles: [
      { username: 'fora', priority: false },
      { username: 'desativado', enabled: false },
      { username: 'restrito', restricted: true },
      { username: 'antigo', addedAt: '2026-12-01T00:00:00Z' },
      { username: 'novo', addedAt: '2026-12-15T00:00:00Z' },
      { username: 'manual', priority: true },
    ],
    cache: {
      ...posts('fora', { same: 3 }),
      ...posts('desativado', { same: 3 }),
      ...posts('restrito', { same: 3 }),
      ...posts('antigo', { event: 3 }),
    },
  });
  assert.deepEqual(result.selected, [
    { username: 'manual', reason: 'manual' },
    { username: 'novo', reason: 'novo' },
  ]);
});

test('novos ocupam no máximo 20% das vagas', () => {
  const fresh = [1, 2, 3, 4, 5].map((n) => ({ username: `n${n}`, addedAt: `2026-12-1${n}T00:00:00Z` }));
  const old = Array.from({ length: 12 }, (_, i) => ({ username: `p${i}` }));
  const cacheOf = (list) => Object.assign({}, ...list.map((p) => posts(p.username, { same: 1 })));

  const full = pick({ profiles: [...fresh, ...old], cache: cacheOf(old), maxPriority: 10 });
  assert.deepEqual(names(full).slice(0, 2), ['n5', 'n4']);
  assert.equal(full.selected.filter((entry) => entry.reason === 'mesmo dia').length, 8);
  assert.equal(full.leftOut.length, 7);

  const spare = pick({ profiles: [...fresh, ...old.slice(0, 3)], cache: cacheOf(old.slice(0, 3)), maxPriority: 10 });
  assert.equal(spare.selected.length, 8);
  assert.deepEqual(spare.leftOut, []);
});

test('novo excedente com post de mesmo dia concorre pelo histórico', () => {
  const result = pick({
    profiles: [
      { username: 'n1', addedAt: '2026-12-15T00:00:00Z' },
      { username: 'n2', addedAt: '2026-12-14T00:00:00Z' },
      { username: 'p' },
    ],
    cache: { ...posts('n2', { same: 5 }), ...posts('p', { same: 1 }) },
    maxPriority: 5,
  });
  assert.deepEqual(result.selected, [
    { username: 'n1', reason: 'novo' },
    { username: 'n2', reason: 'mesmo dia' },
    { username: 'p', reason: 'mesmo dia' },
  ]);
});

test('evento de madrugada em UTC conta no dia de Maceió', () => {
  // Entrada antiga do cache: sem username, postedAt nem sameDay.
  const id = mediaId('2026-12-22T01:00:00Z');
  const eventId = `ig-bar_do_ze-${id}-0`;
  const result = pick({
    profiles: [{ username: 'bar_do_ze' }],
    cache: { [id]: { eventIds: [eventId] } },
    events: [{ id: eventId, date: '2026-12-21T20:00:00' }],
  });
  assert.deepEqual(names(result), ['bar_do_ze']);
});

test('post com mais de 21 dias não conta', () => {
  const result = pick({
    profiles: [{ username: 'a' }],
    cache: posts('a', { same: 3 }, '2026-12-01T15:00:00.000Z'),
  });
  assert.deepEqual(result.selected, []);
});

test('quem não foi lido hoje entra na rodada seguinte', () => {
  const profiles = [{ username: 'prio' }, { username: 'ontem' }, { username: 'hoje' }, { username: 'nunca' }];
  const state = {
    ...empty,
    profiles: {
      prio: read(iso('09:00')),
      ontem: read(iso('19:00', '2026-12-22')),
      hoje: read(iso('09:00')),
    },
  };
  const dayPlan = { date: '2026-12-23', rounds: FULL_ROUNDS, priority: ['prio'], quotaUsd: 0.5 };
  assert.deepEqual(
    selectRoundProfiles({ profiles, state, dayPlan, now: at('11:00') }),
    ['prio', 'ontem', 'nunca'],
  );
});

test('restrito volta após 7 dias', () => {
  const profiles = [{ username: 'r', restricted: true }];
  const run = (day) =>
    selectRoundProfiles({
      profiles,
      state: { ...empty, profiles: { r: read(iso('09:00', day)) } },
      dayPlan: null,
      now: at('09:00'),
    });
  assert.deepEqual(run('2026-12-17'), []);
  assert.deepEqual(run('2026-12-16'), ['r']);
});

test('perfil atrasado não alarga a janela dos outros', () => {
  const now = at('11:00');
  const state = {
    ...empty,
    profiles: { a: read(iso('09:00')), b: read(iso('11:00', '2026-12-18')) },
  };
  const groups = groupByWindow({ usernames: ['a', 'b'], state, now });
  assert.deepEqual(groups.map((g) => [g.profiles, g.limit]), [[['a'], 3], [['b'], 5]]);
  assert.equal(groups[0].since, iso('08:45'));
});

test('lotes respeitam o tamanho e usam o ponto mais antigo', () => {
  const now = at('11:00');
  const usernames = Array.from({ length: 26 }, (_, i) => `p${i}`);
  const state = {
    ...empty,
    profiles: Object.fromEntries(usernames.map((u, i) => [u, read(iso(i === 3 ? '08:50' : '09:00'))])),
  };
  const groups = groupByWindow({ usernames, state, now });
  assert.deepEqual(groups.map((g) => g.profiles.length), [25, 1]);
  assert.equal(groups[0].since, iso('08:35'));
});
