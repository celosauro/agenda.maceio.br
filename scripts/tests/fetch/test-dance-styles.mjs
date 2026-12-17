import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DANCE_FAMILIES,
  DANCE_STYLES,
  danceStyleForMusicCategory,
  detectDanceFormat,
  detectDanceStyles,
  hasDanceEvidence,
  musicCategoryForDanceStyle,
  normalizeDanceStyles,
} from '../../lib/dance-styles.js';
import { detectCategory } from '../../lib/caption-parser.js';

test('detecta estilos de dança citados no texto', () => {
  assert.deepEqual(detectDanceStyles('Aulão de Forró com Professor Wallisson'), ['FORRO']);
  assert.deepEqual(detectDanceStyles('Noite de bachata sensual'), ['BACHATA']);
  assert.deepEqual(detectDanceStyles('Mostra de Dança do Ventre'), ['DANCA_DO_VENTRE']);
  assert.deepEqual(detectDanceStyles('Baile de charme'), ['CHARME']);
});

test('estilo mais específico vence o genérico', () => {
  assert.deepEqual(detectDanceStyles('Samba de gafieira'), ['SAMBA_GAFIEIRA']);
  assert.deepEqual(detectDanceStyles('Roda de samba'), ['SAMBA']);
});

test('texto sem dança não retorna estilo', () => {
  assert.deepEqual(detectDanceStyles('Show de rock na orla'), []);
  assert.deepEqual(detectDanceStyles(''), []);
});

test('normaliza estilos vindos de fontes externas', () => {
  assert.deepEqual(normalizeDanceStyles(['forro', 'BACHATA', 'inexistente']), [
    'FORRO',
    'BACHATA',
  ]);
  assert.deepEqual(normalizeDanceStyles('FORRO'), []);
});

test('detecta o formato do evento de dança', () => {
  assert.equal(detectDanceFormat('Aulão de forró'), 'AULA');
  assert.equal(detectDanceFormat('Baile de bachata'), 'BAILE');
  assert.equal(detectDanceFormat('Mostra de dança do ventre'), 'MOSTRA');
  assert.equal(detectDanceFormat('Espetáculo de ballet'), 'ESPETACULO');
  assert.equal(detectDanceFormat('Roda de samba'), null);
});

test('nome de ritmo isolado não basta para classificar como dança', () => {
  assert.equal(hasDanceEvidence('Forró do Mercado - Viva Gonzagão'), false);
  assert.equal(hasDanceEvidence('Samba do Mercado com Igbonan Rocha'), false);
  assert.equal(hasDanceEvidence('Show de forró com Trio Nordestino'), false);
  assert.equal(hasDanceEvidence('Oswaldo Montenegro - A Dança dos Signos'), false);

  assert.equal(detectCategory('forro do mercado', 'SHOW'), 'FORRO');
  assert.equal(detectCategory('samba do mercado', 'SHOW'), 'SAMBA');
  assert.equal(detectCategory('show de forro com trio nordestino', 'SHOW'), 'FORRO');
  assert.equal(
    detectCategory('oswaldo montenegro - a danca dos signos', 'SHOW'),
    'SHOW',
  );
});

test('ritmo musical vence os formatos genéricos', () => {
  assert.equal(detectCategory('pagode do mercado', 'SHOW'), 'PAGODE');
  assert.equal(detectCategory('festival de forro', 'FESTIVAL'), 'FORRO');
  assert.equal(detectCategory('mostra de samba', 'EXPOSICAO'), 'DANCA');
  assert.equal(detectCategory('roda de samba', 'SHOW'), 'SAMBA');
  assert.equal(detectCategory('samba de gafieira', 'SHOW'), 'SAMBA');
  assert.equal(detectCategory('aulão de forró', 'SHOW'), 'DANCA');
});

test('estilos de dança mapeiam para as categorias de ritmo', () => {
  assert.equal(musicCategoryForDanceStyle('FORRO'), 'FORRO');
  assert.equal(musicCategoryForDanceStyle('SAMBA'), 'SAMBA');
  assert.equal(musicCategoryForDanceStyle('BALLET'), null);
  assert.equal(musicCategoryForDanceStyle('INEXISTENTE'), null);

  assert.equal(danceStyleForMusicCategory('FORRO')?.key, 'FORRO');
  assert.equal(danceStyleForMusicCategory('SAMBA')?.key, 'SAMBA');
  assert.equal(danceStyleForMusicCategory('PAGODE'), null);
  assert.equal(danceStyleForMusicCategory(), null);
});

test('verbo dançar é evidência mesmo sem formato explícito', () => {
  assert.equal(hasDanceEvidence('Simbora Dançar'), true);
  assert.equal(detectCategory('simbora dancar', 'SHOW'), 'DANCA');
});

test('palavras em inglês com "danc" não são evidência de dança', () => {
  // "Tiny Dancer" é nome de música; com "espetáculo" no texto a regra antiga
  // classificava o tributo ao Elton John como Dança.
  assert.equal(
    hasDanceEvidence('Tributo a Elton John com Tiny Dancer em um espetaculo completo'),
    false,
  );
  assert.equal(
    detectCategory('elton john diamonds - tiny dancer - espetaculo', 'TEATRO'),
    'TEATRO',
  );
});

test('contexto explícito de dança vence teatro, mostra e festival', () => {
  assert.equal(detectCategory('mostra de danca do ventre', 'TEATRO'), 'DANCA');
  assert.equal(detectCategory('espetaculo de ballet', 'TEATRO'), 'DANCA');
  assert.equal(detectCategory('festival de danca contemporanea', 'FESTIVAL'), 'DANCA');
  assert.equal(detectCategory('aulão de forró', 'SHOW'), 'DANCA');
  assert.equal(detectCategory('baile de bachata', 'SHOW'), 'DANCA');
});

test('registro de estilos é coerente', () => {
  const familyKeys = new Set(DANCE_FAMILIES.map((family) => family.key));
  const slugs = new Set();

  for (const style of DANCE_STYLES) {
    assert.ok(familyKeys.has(style.family), `${style.key} tem família válida`);
    assert.ok(!slugs.has(style.slug), `${style.slug} é único`);
    slugs.add(style.slug);
    assert.ok(style.label && style.title && style.description && style.intro);
  }
});
