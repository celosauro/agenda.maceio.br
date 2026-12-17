import assert from 'node:assert/strict';
import test from 'node:test';

import { buildVenues, resolveVenue } from '../../lib/venues.mjs';

function event(overrides) {
  return {
    id: 'evt',
    date: '2027-01-01',
    time: '20:00',
    title: 'Evento',
    location: 'REX BAR',
    address: 'Maceió - AL',
    sourceUsername: 'rexjazzbar',
    ...overrides,
  };
}

test('resolveVenue unifica REX BAR, Rex Jazz Bar e o perfil @rexjazzbar', () => {
  for (const value of [
    event(),
    event({ location: 'Rex Jazz Bar novasraizes_', sourceUsername: 'outroperfil' }),
    event({ location: 'Maceió, Alagoas, Brasil' }),
  ]) {
    assert.equal(resolveVenue(value)?.slug, 'rex-bar');
    assert.equal(resolveVenue(value)?.name, 'REX BAR');
    assert.equal(resolveVenue(value)?.instagram, 'rexjazzbar');
  }
});

test('resolveVenue não cria local para cidade sem alias de perfil', () => {
  assert.equal(resolveVenue(event({ location: 'Maceió/AL', sourceUsername: 'semalias' })), null);
});

test('buildVenues agrupa eventos do mesmo local e publica página com 2+ eventos', () => {
  const venues = buildVenues([
    event({ id: '1', location: 'REX BAR' }),
    event({ id: '2', location: 'Rex Jazz Bar novasraizes_', sourceUsername: 'outroperfil' }),
    event({ id: '3', location: 'Maceió, Alagoas, Brasil' }),
  ]);

  assert.equal(venues.length, 1);
  assert.equal(venues[0].slug, 'rex-bar');
  assert.equal(venues[0].eventCount, 3);
  assert.equal(venues[0].hasPage, true);
  assert.equal(venues[0].path, '/locais/rex-bar/');
});

test('buildVenues mantém local com um evento sem página canônica', () => {
  const [venue] = buildVenues([event({ id: '1', location: 'Mutum', sourceUsername: 'mutum.br' })]);

  assert.equal(venue.slug, 'mutum');
  assert.equal(venue.eventCount, 1);
  assert.equal(venue.hasPage, false);
  assert.equal(venue.path, null);
});

test('buildVenues ignora endereço que é apenas a cidade', () => {
  const [venue] = buildVenues([
    event({ id: '1', location: 'Boteco do Cervejeiro', address: 'Maceió - AL' }),
    event({ id: '2', location: 'Boteco do Cervejeiro', address: 'Rua das Flores, 10' }),
  ]);

  assert.equal(venue.address, 'Rua das Flores, 10');
});
