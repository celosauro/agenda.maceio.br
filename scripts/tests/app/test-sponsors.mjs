import assert from 'node:assert/strict';
import test from 'node:test';

import {
  hourInMaceio as spaHourInMaceio,
  isEventUpcomingForSponsor as spaIsUpcoming,
  orderEventsForDisplay as spaOrder,
  resolveSponsorState as spaResolve,
  todayInMaceio as spaTodayInMaceio,
} from '../../../src/utils/sponsors.ts';
import {
  hourInMaceio as staticHourInMaceio,
  isEventUpcomingForSponsor as staticIsUpcoming,
  orderEventsForDisplay as staticOrder,
  resolveSponsorState as staticResolve,
  todayInMaceio as staticTodayInMaceio,
} from '../../lib/sponsors.mjs';

function event(id, date, category = 'SHOW') {
  return {
    id,
    title: `Evento ${id}`,
    date,
    category,
    description: '',
    location: 'Maceió',
    address: 'Maceió - AL',
    price: null,
  };
}

const NOW = new Date('2026-12-17T15:00:00Z'); // 12:00 em America/Maceio

test('patrocínio: hoje e hora usam America/Maceio (SPA e estático)', () => {
  const nearMidnight = new Date('2026-12-18T01:30:00Z'); // 22:30 do dia 17 em Maceió
  for (const [today, hour] of [
    [spaTodayInMaceio, spaHourInMaceio],
    [staticTodayInMaceio, staticHourInMaceio],
  ]) {
    assert.equal(today(nearMidnight), '2026-12-17');
    assert.equal(hour(nearMidnight), 22);
  }
});

test('patrocínio: resolve vitrine, selo e apresentador com UTM', () => {
  const events = [
    event('e1', '2026-12-20T20:00:00'),
    event('e2', '2026-12-21T20:00:00'),
  ];
  const data = {
    sponsors: [
      {
        id: 'marca',
        name: 'Marca Local',
        url: 'https://marcalocal.com.br/promo?ref=agenda',
        activeFrom: '2026-12-01',
        activeUntil: '2026-12-31',
      },
    ],
    placements: [
      { id: 'v1', sponsorId: 'marca', type: 'featured', eventId: 'e2' },
      { id: 's1', sponsorId: 'marca', type: 'badge', eventId: 'e1' },
      { id: 'a1', sponsorId: 'marca', type: 'presenter' },
    ],
  };

  const result = spaResolve(events, data, NOW);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.featuredEventId, 'e2');
  assert.deepEqual(result.badgeEventIds, ['e1']);
  assert.equal(result.events[0].sponsor.placement, 'badge');
  assert.equal(result.events[1].sponsor.placement, 'featured');

  const featuredUrl = new URL(result.events[1].sponsor.url);
  assert.equal(featuredUrl.searchParams.get('utm_source'), 'agenda.maceio.br');
  assert.equal(featuredUrl.searchParams.get('utm_medium'), 'patrocinio');
  assert.equal(featuredUrl.searchParams.get('utm_campaign'), 'evento');
  assert.equal(featuredUrl.searchParams.get('utm_content'), 'e2');
  assert.equal(featuredUrl.searchParams.get('ref'), 'agenda');

  const presenterUrl = new URL(result.presenter.url);
  assert.equal(result.presenter.name, 'Marca Local');
  assert.equal(presenterUrl.searchParams.get('utm_campaign'), 'apresentador');

  // A vitrine vai para a primeira posição; o restante mantém a ordem.
  assert.deepEqual(
    spaOrder(result.events).map((item) => item.id),
    ['e2', 'e1'],
  );
  assert.deepEqual(
    staticOrder(events).map((item) => item.id),
    ['e1', 'e2'],
  );
});

test('patrocínio: teto de 1 vitrine, 2 selos e 1 apresentador gera aviso', () => {
  const events = [
    event('e1', '2026-12-20T20:00:00'),
    event('e2', '2026-12-21T20:00:00'),
    event('e3', '2026-12-22T20:00:00'),
    event('e4', '2026-12-23T20:00:00'),
  ];
  const sponsor = {
    id: 'marca',
    name: 'Marca',
    url: 'https://marca.example/',
  };
  const data = {
    sponsors: [sponsor],
    placements: [
      { id: 'v1', sponsorId: 'marca', type: 'featured', eventId: 'e1' },
      { id: 'v2', sponsorId: 'marca', type: 'featured', eventId: 'e2' },
      { id: 's1', sponsorId: 'marca', type: 'badge', eventId: 'e2' },
      { id: 's2', sponsorId: 'marca', type: 'badge', eventId: 'e3' },
      { id: 's3', sponsorId: 'marca', type: 'badge', eventId: 'e4' },
      { id: 'a1', sponsorId: 'marca', type: 'presenter' },
      { id: 'a2', sponsorId: 'marca', type: 'presenter' },
    ],
  };

  for (const resolve of [spaResolve, staticResolve]) {
    const result = resolve(events, data, NOW);
    assert.equal(result.featuredEventId, 'e1');
    assert.equal(result.badgeEventIds.length <= 2, true);
    assert.ok(result.warnings.some((warning) => warning.includes('Teto de vitrine')));
    assert.ok(result.warnings.some((warning) => warning.includes('Teto de selo')));
    assert.ok(result.warnings.some((warning) => warning.includes('Teto de apresentador')));
  }
});

test('patrocínio: vigência e evento passado expiram automaticamente', () => {
  const events = [
    event('future', '2026-12-20T20:00:00'),
    event('past', '2026-12-16T20:00:00'),
    event('night', '2026-12-17T22:00:00'),
    event('theater', '2026-12-17T20:00:00', 'TEATRO'),
  ];
  const data = {
    sponsors: [
      { id: 'ativo', name: 'Ativo', url: 'https://ativo.example/' },
      {
        id: 'vencido',
        name: 'Vencido',
        url: 'https://vencido.example/',
        activeFrom: '2026-12-01',
        activeUntil: '2026-12-16',
      },
      {
        id: 'futuro',
        name: 'Futuro',
        url: 'https://futuro.example/',
        activeFrom: '2026-12-18',
      },
    ],
    placements: [
      { id: 'p-future', sponsorId: 'ativo', type: 'badge', eventId: 'future' },
      { id: 'p-past', sponsorId: 'ativo', type: 'featured', eventId: 'past' },
      { id: 'p-vencido', sponsorId: 'vencido', type: 'badge', eventId: 'future' },
      { id: 'p-futuro', sponsorId: 'futuro', type: 'presenter' },
    ],
  };

  const result = spaResolve(events, data, NOW);
  assert.equal(result.events.find((item) => item.id === 'past').sponsor, undefined);
  assert.equal(result.events.find((item) => item.id === 'future').sponsor.id, 'ativo');
  assert.equal(result.presenter, null);

  // Na madrugada, evento noturno de ontem segue valendo; teatro não.
  const madrugada = new Date('2026-12-18T04:00:00-03:00');
  for (const isUpcoming of [spaIsUpcoming, staticIsUpcoming]) {
    assert.equal(isUpcoming(event('night', '2026-12-17T22:00:00'), madrugada), true);
    assert.equal(isUpcoming(event('theater', '2026-12-17T20:00:00', 'TEATRO'), madrugada), false);
  }
});

test('patrocínio: órfãos, URL inválida e vigência malformada geram aviso', () => {
  const events = [event('e1', '2026-12-20T20:00:00')];
  const data = {
    sponsors: [
      { id: 'sem-url', name: 'Sem URL', url: 'javascript:alert(1)' },
      { id: 'data-ruim', name: 'Data Ruim', url: 'https://ok.example/', activeFrom: '20/12/2026' },
      { id: 'valido', name: 'Válido', url: 'https://valido.example/' },
    ],
    placements: [
      { id: 'orfao-evento', sponsorId: 'valido', type: 'badge', eventId: 'nao-existe' },
      { id: 'orfao-sponsor', sponsorId: 'nao-existe', type: 'featured', eventId: 'e1' },
      { id: 'tipo-ruim', sponsorId: 'valido', type: 'banner', eventId: 'e1' },
    ],
  };

  for (const resolve of [spaResolve, staticResolve]) {
    const result = resolve(events, data, NOW);
    assert.ok(result.warnings.some((warning) => warning.includes('URL inválida')));
    assert.ok(result.warnings.some((warning) => warning.includes('activeFrom inválido')));
    assert.ok(result.warnings.some((warning) => warning.includes('Patrocínio órfão')));
    assert.ok(result.warnings.some((warning) => warning.includes('tipo inválido')));
    assert.equal(result.presenter, null);
    assert.equal(result.events[0].sponsor, undefined);
  }
});

test('patrocínio: SPA e estático resolvem o mesmo estado', () => {
  const events = [
    event('e1', '2026-12-20T20:00:00'),
    event('e2', '2026-12-21T19:00:00', 'TEATRO'),
    event('e3', '2026-12-17T22:00:00'),
  ];
  const data = {
    sponsors: [
      { id: 'a', name: 'Marca A', url: 'https://a.example/patrocinio' },
      { id: 'b', name: 'Marca B', url: 'https://b.example/' },
    ],
    placements: [
      { id: '1', sponsorId: 'a', type: 'featured', eventId: 'e2' },
      { id: '2', sponsorId: 'b', type: 'badge', eventId: 'e1' },
      { id: '3', sponsorId: 'b', type: 'presenter' },
      { id: '4', sponsorId: 'a', type: 'badge', eventId: 'e3' },
      { id: '5', sponsorId: 'a', type: 'badge', eventId: 'inexistente' },
    ],
  };
  const madrugada = new Date('2026-12-18T04:00:00-03:00');

  assert.deepEqual(spaResolve(events, data, madrugada), staticResolve(events, data, madrugada));
  assert.deepEqual(spaOrder(events), staticOrder(events));
});
