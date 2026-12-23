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
const read = (time) => ({ checkedAt: time });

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

  assert.deepEqual(FULL_ROUNDS, [9, 12, 15, 18, 21]);
  assert.equal(r('08:59'), null);
  assert.equal(r('09:00'), '2026-12-23T09');
  assert.equal(r('12:01'), '2026-12-23T12');
  assert.equal(r('12:10', 'schedule'), null);
  assert.equal(r('12:20', 'schedule'), '2026-12-23T12');
  assert.equal(r('13:50', 'trigger', { ...empty, lastRound: '2026-12-23T12' }), null);
  assert.equal(r('13:50', 'manual', { ...empty, lastRound: '2026-12-23T12' }), '2026-12-23T12');
  assert.equal(r('17:30'), '2026-12-23T15');
});

test('reserva das 21h vale no dia local, já no dia seguinte em UTC', () => {
  for (const hm of ['21:25', '22:25']) {
    assert.equal(resolveRound({ state: empty, now: at(hm), origin: 'schedule' }), '2026-12-23T21');
  }
});

test('plano do dia com outros horários vale só no próprio dia', () => {
  const dayPlan = { date: '2026-12-23', rounds: [9, 15], priority: [], quotaUsd: 0.2 };
  const r = (state) =>
    resolveRound({ state: { ...empty, ...state }, now: at('12:30'), origin: 'trigger' });

  assert.equal(r({ dayPlan }), '2026-12-23T09');
  assert.equal(r({ dayPlan: { ...dayPlan, date: '2026-12-22' } }), '2026-12-23T12');
  assert.equal(r({ dayPlan, lastRound: '2026-12-23T12' }), null);
});

test('cota: valor fixo por dia, que só diminui quando o ciclo aperta', () => {
  const q = (extra = {}) => {
    const plan = planQuota({
      usageUsd: 0,
      limitUsd: 19,
      cycleEnd: '2027-01-22T09:00:00-03:00',
      now: at('09:00'),
      activeProfiles: 100,
      ...extra,
    });
    assert.deepEqual(plan.rounds, FULL_ROUNDS);
    return [Number(plan.quotaUsd.toFixed(4)), plan.maxPriority, plan.overBudget];
  };
  const inDays = (days) => new Date(at('09:00').getTime() + days * 86_400_000).toISOString();

  assert.deepEqual(q(), [0.52, 22, false]);
  assert.deepEqual(q({ limitUsd: 100 }), [0.52, 22, false]);
  assert.deepEqual(q({ usageUsd: 6, cycleEnd: inDays(20) }), [0.51, 20, false]);
  assert.deepEqual(q({ usageUsd: 15.6 }), [0.02, 0, true]);
  assert.deepEqual(q({ usageUsd: 18 }), [0, 0, true]);
  assert.deepEqual(q({ usageUsd: NaN, cycleEnd: null }), [0.52, 22, false]);

  // Orçamento maior não aumenta o gasto do dia nem passa do ponto de pausa.
  assert.deepEqual(q({ cycleBudgetUsd: 50 }), [0.52, 22, false]);
  assert.deepEqual(q({ cycleBudgetUsd: 50, usageUsd: 17, cycleEnd: inDays(1) }), [0.1, 0, true]);
  for (const cycleBudgetUsd of [NaN, 0, -1]) {
    assert.deepEqual(q({ cycleBudgetUsd, usageUsd: 6, cycleEnd: inDays(20) }), [0.51, 20, false]);
  }

  assert.deepEqual(q({ activeProfiles: 107 }), [0.52, 15, false]);
  assert.deepEqual(q({ activeProfiles: 110 }), [0.52, 12, false]);
  assert.deepEqual(q({ activeProfiles: 125 }), [0.52, 0, true]);
  assert.deepEqual(q({ activeProfiles: 5 }), [0.52, 5, false]);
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

test('demais perfis são lidos às 12h e às 15h; prioritários, em todas', () => {
  const profiles = [{ username: 'prio' }, { username: 'b' }];
  const dayPlan = { date: '2026-12-23', rounds: FULL_ROUNDS, priority: ['prio'], quotaUsd: 0.5 };
  const run = (hm, lastRead) =>
    selectRoundProfiles({
      profiles,
      state: { ...empty, profiles: { prio: read(lastRead), b: read(lastRead) } },
      dayPlan,
      now: at(hm),
    });

  assert.deepEqual(run('09:01', iso('15:01', '2026-12-22')), ['prio']);
  assert.deepEqual(run('12:01', iso('15:01', '2026-12-22')), ['prio', 'b']);
  assert.deepEqual(run('15:01', iso('12:01')), ['prio', 'b']);
  assert.deepEqual(run('18:01', iso('15:01')), ['prio']);
  assert.deepEqual(run('21:01', iso('15:01')), ['prio']);

  // Leitura perdida às 12h entra às 15h; perdida às 15h, entra às 18h.
  assert.deepEqual(run('15:01', iso('15:01', '2026-12-22')), ['prio', 'b']);
  assert.deepEqual(run('18:01', iso('12:01')), ['prio', 'b']);
});

test('perfil nunca lido entra na primeira leitura do dia', () => {
  const run = (hm) =>
    selectRoundProfiles({ profiles: [{ username: 'x' }], state: empty, dayPlan: null, now: at(hm) });
  assert.deepEqual(run('09:01'), []);
  assert.deepEqual(run('12:01'), ['x']);
});

test('restrito volta após 7 dias, a partir das 12h', () => {
  const profiles = [{ username: 'r', restricted: true }];
  const run = (day, hm = '12:00') =>
    selectRoundProfiles({
      profiles,
      state: { ...empty, profiles: { r: read(iso('12:00', day)) } },
      dayPlan: null,
      now: at(hm),
    });
  assert.deepEqual(run('2026-12-17'), []);
  assert.deepEqual(run('2026-12-16'), ['r']);
  assert.deepEqual(run('2026-12-15', '09:00'), []);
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

test('janela normal de 3 horas não se mistura com leitura atrasada', () => {
  const state = {
    ...empty,
    profiles: {
      a: read(iso('09:00')),
      atrasado: read(iso('21:00', '2026-12-22')),
      b: read(iso('15:00', '2026-12-22')),
    },
  };
  const groups = groupByWindow({ usernames: ['a', 'atrasado', 'b'], state, now: at('12:00') });
  assert.deepEqual(
    groups.map((g) => [g.profiles, g.since, g.limit]),
    [
      [['a'], iso('08:45'), 3],
      [['atrasado'], iso('20:45', '2026-12-22'), 5],
      [['b'], iso('14:45', '2026-12-22'), 5],
    ],
  );
});
