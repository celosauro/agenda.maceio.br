import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildDraftPrompt,
  promoteApprovedDrafts,
  selectDraftCandidates,
} from '../../lib/editorial-drafts.js';

const event = (id, extra = {}) => ({
  id,
  title: `Evento ${id}`,
  date: '2026-12-20T20:00:00',
  description: 'Legenda original',
  location: 'Rex Bar',
  destaque: 'nao',
  ...extra,
});

test('candidatos são os vigentes sem texto próprio, destaques primeiro e depois por data', () => {
  const events = [
    event('passado', { date: '2026-12-18' }),
    event('com-descricao', { descriptionEditorial: true }),
    event('com-nota', { editorial: 'Nota.' }),
    event('depois', { date: '2026-12-30' }),
    event('antes', { date: '2026-12-21' }),
    event('destaque', { date: '2027-01-05', destaque: 'sim' }),
    event('ja-rascunhado'),
  ];

  const ids = selectDraftCandidates(events, {
    today: '2026-12-19',
    drafts: { 'ja-rascunhado': { draft: 'x' } },
  }).map((item) => item.id);

  assert.deepEqual(ids, ['destaque', 'antes', 'depois']);
});

test('limit corta a lista de candidatos', () => {
  const events = [event('a'), event('b'), event('c')];

  assert.equal(selectDraftCandidates(events, { today: '2026-12-19', limit: 2 }).length, 2);
});

test('o prompt leva os dados do evento e proíbe inventar', () => {
  const prompt = buildDraftPrompt(event('a', { time: '20:00', priceNote: 'Consulte' }));

  for (const fragment of ['Evento a', 'Rex Bar', '20:00', 'Legenda original', 'Não invente']) {
    assert.ok(prompt.includes(fragment), fragment);
  }
});

test('só rascunho marcado como aprovado vai para a curadoria, sem sobrescrever texto existente', () => {
  const { descriptions, remaining, promoted } = promoteApprovedDrafts(
    {
      a: { draft: ' Texto revisado. ', approved: true },
      b: { draft: 'Ainda não revisado.', approved: false },
      c: { draft: 'Outro texto.', approved: true },
      d: { draft: '   ', approved: true },
    },
    { c: 'Texto já publicado.' },
  );

  assert.deepEqual(promoted, ['a']);
  assert.deepEqual(descriptions, { c: 'Texto já publicado.', a: 'Texto revisado.' });
  assert.deepEqual(Object.keys(remaining), ['b', 'c', 'd']);
});
