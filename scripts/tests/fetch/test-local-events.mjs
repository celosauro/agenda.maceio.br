import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildEvents } from '../../lib/events.mjs';
import { filterLocalEvents, isOutsideMaceio } from '../../lib/local-events.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('identifica eventos claramente de outra cidade', () => {
  assert.equal(
    isOutsideMaceio({
      title: 'Prepare-se para uma noite eletrizante em Garanhuns',
      location: 'FC oficial Rock em Dobro',
      address: 'Maceió - AL',
    }),
    true,
  );

  assert.equal(
    isOutsideMaceio({
      title: 'Que noite, Arapiraca!',
      location: 'Rock Maracatu',
      address: 'Maceió - AL',
    }),
    true,
  );

  assert.equal(
    isOutsideMaceio({
      title: 'O choro alagoano também tem encontro marcado no Festival Hermeto Pascoal!',
      location: 'Arapiraca Alagoas',
      address: 'Maceió - AL',
    }),
    true,
  );

  assert.equal(
    isOutsideMaceio({
      title: 'Hoje estamos conferindo de perto as peças do nosso acervo',
      location: 'Ilha Do Ferro, Alagoas, Brazil',
      address: 'Maceió - AL',
    }),
    true,
  );
});

test('mantém eventos de Maceió mesmo com convidados de outras cidades', () => {
  assert.equal(
    isOutsideMaceio({
      title: 'Natal de luz na praça',
      location: 'Praça das Aroeiras',
      address: 'Maceió - AL',
    }),
    false,
  );

  assert.equal(
    isOutsideMaceio({
      title: 'MACEIÓ, A GAIA VAI GIRAR!',
      location: 'REX BAR',
      address: 'Maceió - AL',
      description: 'Diretamente do Rio de Janeiro, DJ Costa.',
    }),
    false,
  );

  assert.equal(
    isOutsideMaceio({
      title: 'Tem som novo chegando pra deixar essa festa ainda mais completa',
      location: 'Mutum',
      address: 'Maceió - AL',
      description: 'De São Paulo, Pensa Nuvem. De Alagoas, Clariar.',
    }),
    false,
  );
});

test('filtra apenas os eventos de outra cidade', () => {
  const local = {
    id: 'local',
    title: 'Forró do Mercado',
    location: 'Mercado das Artes 31',
    address: 'Maceió - AL',
  };
  const outside = {
    id: 'fora',
    title: 'Prepare-se para uma noite eletrizante em Garanhuns',
    location: 'FC oficial Rock em Dobro',
    address: 'Maceió - AL',
  };

  assert.deepEqual(
    filterLocalEvents([local, outside]).map((event) => event.id),
    ['local'],
  );
});

test('cityOverride dispensa o filtro de cidade para posts curados', () => {
  const curated = {
    id: 'curado',
    title: 'Prepare-se para uma noite eletrizante em Garanhuns',
    location: 'FC oficial Rock em Dobro',
    address: 'Maceió - AL',
    cityOverride: true,
  };

  assert.equal(isOutsideMaceio(curated), false);
  assert.deepEqual(
    filterLocalEvents([curated]).map((event) => event.id),
    ['curado'],
  );
});

test('curadoria ainda descarta evento com endereço em outra cidade', () => {
  const curitiba = {
    id: 'curitiba',
    title: 'Alô, criançada do Pinheirinho',
    location: 'Praça Zumbi dos Palmares',
    address: 'Maceió - AL',
    description:
      '📍 Praça Zumbi dos Palmares, Pinheirinho, Curitiba\nEvento gratuito.',
    cityOverride: true,
  };

  const convidado = {
    id: 'convidado',
    title: 'MACEIÓ, A GAIA VAI GIRAR!',
    location: 'REX BAR',
    address: 'Maceió - AL',
    description: 'Diretamente do Rio de Janeiro, DJ Costa.',
    cityOverride: true,
  };

  assert.equal(isOutsideMaceio(curitiba), true);
  assert.equal(isOutsideMaceio(convidado), false);
  assert.deepEqual(
    filterLocalEvents([curitiba, convidado]).map((event) => event.id),
    ['convidado'],
  );
});

test('buildEvents não publica eventos de outra cidade', () => {
  const events = buildEvents(ROOT);
  const outside = events.filter((event) => isOutsideMaceio(event));

  assert.deepEqual(
    outside.map((event) => event.id),
    [],
    'a agenda publicada deve conter apenas eventos de Maceió',
  );
});
