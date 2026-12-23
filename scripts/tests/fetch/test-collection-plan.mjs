import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeState } from '../../lib/collection-state.mjs';
import {
  FULL_ROUNDS,
  groupByWindow,
  planQuota,
  profileActivity,
  postedAtFromMediaId,
  resolveRound,
  selectFrequent,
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
  const quota = (extra = {}) =>
    Number(
      planQuota({
        usageUsd: 0,
        limitUsd: 19,
        cycleEnd: '2027-01-22T09:00:00-03:00',
        now: at('09:00'),
        profiles: 100,
        active: 100,
        ...extra,
      }).quotaUsd.toFixed(4),
    );
  const inDays = (days) => new Date(at('09:00').getTime() + days * 86_400_000).toISOString();

  assert.equal(quota(), 0.52);
  assert.equal(quota({ limitUsd: 100 }), 0.52);
  assert.equal(quota({ usageUsd: 6, cycleEnd: inDays(20) }), 0.51);
  assert.equal(quota({ usageUsd: 18 }), 0);
  assert.equal(quota({ usageUsd: NaN, cycleEnd: null }), 0.52);

  // Orçamento maior não aumenta o gasto do dia nem passa do ponto de pausa.
  assert.equal(quota({ cycleBudgetUsd: 50 }), 0.52);
  assert.equal(quota({ cycleBudgetUsd: 50, usageUsd: 17, cycleEnd: inDays(1) }), 0.1);
  for (const cycleBudgetUsd of [NaN, 0, -1]) {
    assert.equal(quota({ cycleBudgetUsd, usageUsd: 6, cycleEnd: inDays(20) }), 0.51);
  }
});

test('cota paga primeiro a leitura a cada 2 dias, depois as 2 por dia e por fim os prioritários', () => {
  const split = (extra) => {
    const plan = planQuota({ usageUsd: NaN, now: at('09:00'), ...extra });
    assert.deepEqual(plan.rounds, FULL_ROUNDS);
    return [plan.maxFrequent, plan.maxPriority, plan.overBudget];
  };

  // 0,52 − 40 posts × 0,003 − 107 × 0,00075 = 0,31975.
  assert.deepEqual(split({ profiles: 107, active: 77, postsPerDay: 40 }), [77, 32, false]);
  // Com 102 novos sem histórico, a reserva deles (0,0012 cada) reduz as leituras.
  assert.deepEqual(split({ profiles: 209, active: 179, postsPerDay: 40, unknown: 102 }), [53, 0, false]);
  assert.deepEqual(split({ profiles: 5, active: 5 }), [5, 5, false]);
  assert.deepEqual(split({ profiles: 600, active: 600, postsPerDay: 40 }), [0, 0, true]);
});

test('atividade: post em 14 dias, novos sem histórico e posts por dia da última semana', () => {
  const profiles = [
    { username: 'ativo' },
    { username: 'parado' },
    { username: 'novo', addedAt: '2026-12-20T00:00:00Z' },
    { username: 'restrito', restricted: true },
    { username: 'off', enabled: false },
  ];
  const cache = {
    ...posts('ativo', { event: 14 }),
    ...posts('parado', { event: 3 }, '2026-12-05T15:00:00.000Z'),
    ...posts('restrito', { event: 7 }),
  };
  assert.deepEqual(profileActivity({ profiles, cache, events: [], now: at('09:00') }), {
    profiles: 3, active: 2, unknown: 1, postsPerDay: 2,
  });
});

test('duas leituras por dia: prioritários, depois quem mais anuncia, novos por último e parados nunca', () => {
  const input = {
    profiles: ['parado', 'novo', 'pouco', 'muito', 'prio', 'fixo', 'fora'].map((username) => ({
      username,
      ...(username === 'novo' ? { addedAt: '2026-12-20T00:00:00Z' } : {}),
      ...(username === 'fixo' ? { priority: true } : {}),
    })),
    cache: {
      ...posts('parado', { same: 9 }, '2026-12-05T15:00:00.000Z'),
      ...posts('pouco', { plain: 1 }),
      ...posts('muito', { event: 3 }),
      ...posts('prio', { same: 1 }),
    },
    events: [],
    now: at('09:00'),
    priority: ['prio'],
  };
  assert.deepEqual(selectFrequent({ ...input, maxFrequent: 10 }), ['prio', 'fixo', 'muito', 'pouco', 'novo']);
  assert.deepEqual(selectFrequent({ ...input, maxFrequent: 3 }), ['prio', 'fixo', 'muito']);
  assert.deepEqual(selectFrequent({ ...input, maxFrequent: 0 }), []);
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

test('parados são lidos a cada 2 dias, metade em cada dia', () => {
  const profiles = Array.from({ length: 40 }, (_, i) => ({ username: `p${i}` }));
  let state = {
    ...empty,
    profiles: Object.fromEntries(profiles.map((p) => [p.username, read(iso('12:01', '2026-12-23'))])),
  };
  const reads = new Map(profiles.map((p) => [p.username, 0]));
  const perDay = [];

  for (let day = 24; day <= 31; day += 1) {
    const date = `2026-12-${day}`;
    const dayPlan = { date, rounds: FULL_ROUNDS, priority: [], frequent: ['p0'], quotaUsd: 0.5 };
    let total = 0;
    for (const hour of FULL_ROUNDS) {
      const now = at(`${String(hour).padStart(2, '0')}:01`, date);
      const chosen = selectRoundProfiles({ profiles, state, dayPlan, now });
      total += chosen.length;
      for (const username of chosen) reads.set(username, reads.get(username) + 1);
      state = {
        ...state,
        profiles: {
          ...state.profiles,
          ...Object.fromEntries(chosen.map((username) => [username, read(now.toISOString())])),
        },
      };
    }
    perDay.push(total);
  }

  assert.equal(reads.get('p0'), 16);
  assert.deepEqual([...new Set([...reads.values()].slice(1))], [4]);
  assert.ok(perDay.every((total) => total >= 14 && total <= 29), perDay.join());
});

test('parado que perdeu a leitura entra no dia seguinte', () => {
  const profiles = [{ username: 'a' }, { username: 'b' }];
  const dayPlan = { date: '2026-12-23', rounds: FULL_ROUNDS, priority: [], frequent: [], quotaUsd: 0.5 };
  const state = {
    ...empty,
    profiles: { a: read(iso('12:00', '2026-12-20')), b: read(iso('12:00', '2026-12-20')) },
  };
  assert.deepEqual(selectRoundProfiles({ profiles, state, dayPlan, now: at('12:01') }), ['a', 'b']);
  assert.deepEqual(selectRoundProfiles({ profiles, state, dayPlan, now: at('09:01') }), []);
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
