import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyCuratedContext,
  buildCuratedCacheIndex,
  buildCuratedPosts,
  curatedCacheEntrySatisfied,
  isCuratedPostActive,
  mergeCuratedProfiles,
  normalizeCategory,
  normalizeExpiry,
  normalizePostUrl,
  parseActive,
  parseCuratedPostRows,
  postShortcode,
  shouldReprocessCuratedCacheEntry,
} from '../../lib/curated-posts.js';

test('normaliza URLs de post e reel para o shortcode', () => {
  assert.deepEqual(normalizePostUrl('https://www.instagram.com/p/ABC123/?igsh=x'), {
    url: 'https://www.instagram.com/p/ABC123/',
    shortcode: 'ABC123',
    username: '',
  });

  assert.deepEqual(normalizePostUrl('https://www.instagram.com/fmacmaceio/reel/XYZ789/'), {
    url: 'https://www.instagram.com/p/XYZ789/',
    shortcode: 'XYZ789',
    username: 'fmacmaceio',
  });

  assert.equal(normalizePostUrl('https://example.com/p/ABC/'), null);
  assert.equal(postShortcode('https://www.instagram.com/reels/QQQ111/'), 'QQQ111');
});

test('normaliza categoria, validade e ativo', () => {
  assert.equal(normalizeCategory('stand-up'), 'STANDUP');
  assert.equal(normalizeCategory('Exposição'), 'EXPOSICAO');
  assert.equal(normalizeCategory('Forró'), 'FORRO');
  assert.equal(normalizeCategory('inventada'), null);
  assert.equal(normalizeCategory(''), null);

  assert.equal(normalizeExpiry('2027-01-31'), '2027-01-31');
  assert.equal(normalizeExpiry('31/01/2027'), '2027-01-31');
  assert.equal(normalizeExpiry('31/02/2027'), null);
  assert.equal(normalizeExpiry('amanhã'), null);

  assert.equal(parseActive('sim'), true);
  assert.equal(parseActive('não'), false);
  assert.equal(parseActive(''), true);
  assert.equal(parseActive('', false), false);
});

test('lê a aba sem cabeçalho (uma URL por linha)', () => {
  const rows = [
    ['https://www.instagram.com/p/DgumMihjfxb/?lqvp=abc'],
    ['https://www.instagram.com/p/Df4xwEhFsvy/?cnvx=def'],
    ['https://www.instagram.com/p/Df5a8DkCfbC/?fqnt=ghi'],
  ];

  const parsed = parseCuratedPostRows(rows, { today: '2026-12-11' });

  assert.deepEqual(
    parsed.posts.map((post) => post.shortcode),
    ['DgumMihjfxb', 'Df4xwEhFsvy', 'Df5a8DkCfbC'],
  );
  assert.equal(parsed.posts[0].url, 'https://www.instagram.com/p/DgumMihjfxb/');
  assert.equal(parsed.profiles.length, 0);
  assert.equal(parsed.ignored.length, 0);
});

test('lê cabeçalho, contexto de perfil, validade e duplicatas', () => {
  const rows = [
    ['url', 'perfil', 'categoria', 'local', 'endereco', 'observacao', 'expira_em', 'ativo'],
    [
      'https://www.instagram.com/artistarecife/p/AAA111/',
      'artistarecife',
      'Show',
      'Teatro Deodoro',
      'Praça Multieventos, Maceió - AL',
      'Turnê Maceió',
      '31/01/2027',
      'sim',
    ],
    [
      'https://www.instagram.com/p/BBB222/',
      'artistarecife',
      'stand-up',
      '',
      '',
      'Reprocessamento',
      '',
      'sim',
    ],
    ['https://www.instagram.com/p/CCC333/', '', '', '', '', '', '', 'nao'],
    ['https://www.instagram.com/p/DDD444/', '', '', '', '', 'Expirado', '01/01/2020', ''],
    ['não é uma url', '', '', '', '', '', '', ''],
    ['https://www.instagram.com/p/AAA111/', 'artistarecife', 'SHOW', 'Outro local', '', '', '', ''],
  ];

  const parsed = parseCuratedPostRows(rows, { today: '2026-12-11' });

  assert.deepEqual(
    parsed.posts.map((post) => post.shortcode),
    ['AAA111', 'BBB222'],
  );
  // A última linha vence e atualiza o contexto do post duplicado.
  assert.equal(parsed.posts[0].note, undefined);
  assert.equal(parsed.posts[0].location, 'Outro local');
  assert.equal(parsed.posts[1].category, 'STANDUP');
  assert.equal(parsed.ignored.length, 2);
  assert.equal(parsed.expired.length, 1);
  assert.equal(parsed.duplicates.length, 1);

  assert.deepEqual(parsed.profiles, [
    {
      username: 'artistarecife',
      curated: true,
      category: 'SHOW',
      defaultLocation: 'Teatro Deodoro',
      defaultAddress: 'Praça Multieventos, Maceió - AL',
    },
  ]);
});

test('combina contexto da planilha com perfil monitorado', () => {
  const merged = mergeCuratedProfiles(
    [
      {
        username: 'artistarecife',
        category: 'BARZINHO',
        defaultLocation: 'Casa do Artista',
        defaultAddress: 'Recife - PE',
      },
    ],
    [
      {
        username: 'artistarecife',
        category: 'SHOW',
        defaultLocation: 'Teatro Deodoro',
      },
    ],
  );

  assert.equal(merged.length, 1);
  assert.equal(merged[0].category, 'SHOW');
  assert.equal(merged[0].defaultLocation, 'Teatro Deodoro');
  // Endereço não informado na planilha mantém o do perfil monitorado.
  assert.equal(merged[0].defaultAddress, 'Recife - PE');
  assert.equal(merged[0].curated, true);
});

test('buildCuratedPosts devolve o formato gravado pelo sync', () => {
  const built = buildCuratedPosts({
    rows: [['https://www.instagram.com/p/ABC123/', 'artistarecife', 'SHOW']],
    monitoredProfiles: [],
    today: '2026-12-11',
  });

  assert.equal(built.sheet, undefined);
  assert.equal(built.posts.length, 1);
  assert.equal(built.profiles.length, 1);
  assert.equal(built.profiles[0].defaultAddress, 'Maceió - AL');
});

test('cache: post sem eventos precisa ser reprocessado', () => {
  const cache = {
    '1': { method: 'heuristic', eventIds: [], permalink: 'https://www.instagram.com/p/AAA/' },
    '2': { method: 'gemini', eventIds: ['ig-1'], permalink: 'https://www.instagram.com/reel/BBB/' },
    '3': { method: 'skipped', eventIds: [], permalink: 'https://www.instagram.com/p/CCC/' },
    '4': {
      method: 'heuristic',
      eventIds: [],
      outsideCity: true,
      permalink: 'https://www.instagram.com/p/DDD/',
    },
    '5': {
      method: 'skipped',
      eventIds: [],
      curated: true,
      permalink: 'https://www.instagram.com/p/EEE/',
    },
  };

  const index = buildCuratedCacheIndex(cache);

  assert.equal(curatedCacheEntrySatisfied(index.get('AAA')), false);
  assert.equal(curatedCacheEntrySatisfied(index.get('BBB')), true);
  assert.equal(curatedCacheEntrySatisfied(index.get('CCC')), false);
  assert.equal(curatedCacheEntrySatisfied(index.get('DDD')), true);
  assert.equal(curatedCacheEntrySatisfied(index.get('EEE')), true);
  assert.equal(shouldReprocessCuratedCacheEntry(index.get('AAA')), true);
  assert.equal(shouldReprocessCuratedCacheEntry(index.get('BBB')), false);
  assert.equal(shouldReprocessCuratedCacheEntry(index.get('DDD')), false);
  assert.equal(shouldReprocessCuratedCacheEntry(index.get('EEE')), false);
  assert.equal(shouldReprocessCuratedCacheEntry(undefined), true);
});

test('aplica bypass de cidade e overrides da curadoria', () => {
  const event = {
    id: 'ig-x',
    title: 'Turnê',
    category: 'SHOW',
    location: 'Recife',
    address: 'Recife - PE',
    danceStyles: ['FORRO'],
    danceFormat: 'BAILE',
  };

  const curated = applyCuratedContext(event, {
    category: 'SHOW',
    location: 'Teatro Deodoro',
    address: 'Maceió - AL',
  });

  assert.equal(curated.cityOverride, true);
  assert.equal(curated.location, 'Teatro Deodoro');
  assert.equal(curated.address, 'Maceió - AL');
  assert.equal(curated.danceStyles, undefined);
  assert.equal(curated.danceFormat, undefined);
  // O evento original não é mutado.
  assert.equal(event.cityOverride, undefined);
});

test('expiração é inclusiva no fuso de Maceió', () => {
  assert.equal(isCuratedPostActive({ expiresAt: '2026-12-11' }, '2026-12-11'), true);
  assert.equal(isCuratedPostActive({ expiresAt: '2026-12-11' }, '2026-12-12'), false);
  assert.equal(isCuratedPostActive({ active: false }, '2026-12-11'), false);
  assert.equal(isCuratedPostActive({}, '2026-12-11'), true);
});

test('aceita a categoria Natal na planilha de posts', () => {
  assert.equal(normalizeCategory('Natal'), 'NATAL');
  assert.equal(normalizeCategory('Natalino'), 'NATAL');
});

test('aceita a categoria Gospel na planilha de posts', () => {
  for (const value of ['Gospel', 'Louvor', 'Worship', 'Música cristã']) {
    assert.equal(normalizeCategory(value), 'GOSPEL', value);
  }
});

test('local de igreja na planilha vira Gospel, salvo categoria explícita', () => {
  const event = { category: 'SHOW', location: 'Orla' };
  assert.equal(applyCuratedContext(event, { location: 'Igreja São José' }).category, 'GOSPEL');
  assert.equal(
    applyCuratedContext(event, { location: 'Igreja São José', category: 'NATAL' }).category,
    'NATAL',
  );
  assert.equal(applyCuratedContext(event, { location: 'Teatro Deodoro' }).category, 'SHOW');
});
