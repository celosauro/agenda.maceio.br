import test from 'node:test';
import assert from 'node:assert/strict';

import {
  danceGenreBlock,
  danceHubBlock,
  dancePageKeys,
  genreDanceBlock,
} from '../../lib/genre-links.mjs';

const danceEvent = (id, styles) => ({ id, category: 'DANCA', danceStyles: styles });

test('conta estilos e famílias de dança com a regra de 2 eventos', () => {
  const published = dancePageKeys([
    danceEvent('1', ['FORRO']),
    danceEvent('2', ['FORRO']),
    danceEvent('3', ['BACHATA']),
    { id: '4', category: 'SHOW', danceStyles: ['FORRO'] },
  ]);

  assert.equal(published.styleKeys.has('FORRO'), true);
  assert.equal(published.styleKeys.has('BACHATA'), false);
  assert.equal(published.familyKeys.has('SALAO'), true);
  assert.equal(published.familyKeys.has('PALCO'), false);
});

test('link de ritmo para dança prefere o estilo publicado', () => {
  const published = dancePageKeys([danceEvent('1', ['FORRO']), danceEvent('2', ['FORRO'])]);

  assert.deepEqual(genreDanceBlock('FORRO', published), {
    intro: 'Também há aulas e bailes de forró na agenda de Dança.',
    links: [{ label: 'Dança › Forró', path: '/categorias/danca/forro/' }],
  });
});

test('link de ritmo para dança cai para a família quando o estilo não existe', () => {
  const published = dancePageKeys([
    danceEvent('1', ['SALSA']),
    danceEvent('2', ['BACHATA']),
  ]);

  assert.deepEqual(genreDanceBlock('FORRO', published), {
    intro: 'Também há aulas e bailes de forró na agenda de Dança.',
    links: [{ label: 'Dança de salão', path: '/categorias/danca/salao/' }],
  });
});

test('link de ritmo para dança cai para o hub quando não há página de dança', () => {
  const published = dancePageKeys([]);

  assert.deepEqual(genreDanceBlock('SAMBA', published), {
    intro: 'Também há aulas e bailes na agenda de Dança.',
    links: [{ label: 'Agenda de dança', path: '/categorias/danca/' }],
  });
});

test('pagode não tem cross-link de dança', () => {
  const published = dancePageKeys([danceEvent('1', ['FORRO']), danceEvent('2', ['FORRO'])]);

  assert.equal(genreDanceBlock('PAGODE', published), null);
});

test('link inverso de estilo de dança aponta para a categoria de ritmo', () => {
  assert.deepEqual(danceGenreBlock('FORRO'), {
    intro: 'Shows e noites de forró estão na categoria Forró.',
    links: [{ label: 'Forró em Maceió', path: '/categorias/forro/' }],
  });

  assert.deepEqual(danceGenreBlock('SAMBA'), {
    intro: 'Shows e rodas de samba estão na categoria Samba.',
    links: [{ label: 'Samba em Maceió', path: '/categorias/samba/' }],
  });

  assert.equal(danceGenreBlock('BALLET'), null);
  assert.equal(danceGenreBlock('INEXISTENTE'), null);
});

test('hub de dança aponta para as três categorias de ritmo', () => {
  const block = danceHubBlock();

  assert.deepEqual(
    block.links.map((link) => link.path),
    ['/categorias/samba/', '/categorias/pagode/', '/categorias/forro/'],
  );
});
