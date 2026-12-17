import assert from 'node:assert/strict';
import test from 'node:test';

import { config as todayConfig } from '../../publish/generate-today-carousel.mjs';
import { TODAY_COPY } from '../../lib/carousel-copy.mjs';
import {
  ALT_TEXT_MAX_CHARS,
  agendaUrl,
  buildCaption,
  coverAltText,
  ctaAltText,
} from '../../lib/carousel-layout.mjs';
import { isTodayDate, selectTodayEvents, todayLabel } from '../../lib/today-events.mjs';

function event(date, title, category = 'SHOW') {
  return {
    id: `evt-${date}-${title}`,
    title,
    date,
    time: null,
    category,
    location: 'Local de teste',
    address: '',
    price: null,
    description: '',
    thumbnail: '',
  };
}

const NOON = new Date('2026-12-11T12:00:00-03:00');
const MADRUGADA = new Date('2026-12-12T02:00:00-03:00');

test('isTodayDate usa o dia de Maceió na madrugada', () => {
  assert.ok(isTodayDate('2026-12-11T20:00:00', NOON));
  assert.ok(isTodayDate('2026-12-11', NOON));
  assert.equal(isTodayDate('2026-12-12T20:00:00', NOON), false);
  assert.equal(isTodayDate('2026-12-10T20:00:00', NOON), false);

  // 02:00 de sábado em Maceió: a noite de sexta ainda conta como hoje.
  assert.ok(isTodayDate('2026-12-11T22:00:00', MADRUGADA));
  assert.ok(isTodayDate('2026-12-12T20:00:00', MADRUGADA));

  assert.equal(isTodayDate('', NOON), false);
  assert.equal(isTodayDate('data-invalida', NOON), false);

  // 2026-12-12T01:00Z = 2026-12-11 22:00 em Maceió (ainda sexta).
  const utcRunner = new Date('2026-12-12T01:00:00Z');
  assert.ok(isTodayDate('2026-12-11T20:00:00', utcRunner));
  assert.equal(isTodayDate('2026-12-12T20:00:00', utcRunner), false);
});

test('selectTodayEvents mantém só o dia corrente e a madrugada válida', () => {
  const events = [
    event('2026-12-11T20:00:00', 'Show hoje'),
    event('2026-12-11', 'Feira de hoje', 'FESTIVAL'),
    event('2026-12-12T20:00:00', 'Amanhã'),
    event('2026-12-10T20:00:00', 'Teatro de ontem', 'TEATRO'),
  ];

  assert.deepEqual(
    selectTodayEvents(events, NOON).map((item) => item.title),
    ['Show hoje', 'Feira de hoje'],
  );

  // Na madrugada, shows da noite anterior seguem válidos; teatro não.
  const nightEvents = [
    event('2026-12-11T22:00:00', 'Show da madrugada'),
    event('2026-12-11T20:00:00', 'Teatro da noite', 'TEATRO'),
    event('2026-12-12T20:00:00', 'Show de sábado'),
  ];

  assert.deepEqual(
    selectTodayEvents(nightEvents, MADRUGADA).map((item) => item.title),
    ['Show da madrugada', 'Show de sábado'],
  );

  // Ao meio-dia de sábado o evento de sexta já não entra.
  const saturdayNoon = new Date('2026-12-12T12:00:00-03:00');
  assert.deepEqual(
    selectTodayEvents(nightEvents, saturdayNoon).map((item) => item.title),
    ['Show de sábado'],
  );
});

test('todayLabel monta o dia por extenso em português', () => {
  assert.equal(todayLabel(NOON), 'Sexta, 11 de dezembro');
  assert.equal(todayLabel(MADRUGADA), 'Sábado, 12 de dezembro');
  assert.equal(todayLabel(new Date('2027-01-01T12:00:00-03:00')), 'Sexta, 1 de janeiro');
  // 2026-12-12T02:00Z = 2026-12-11 23:00 em Maceió.
  assert.equal(todayLabel(new Date('2026-12-12T02:00:00Z')), 'Sexta, 11 de dezembro');
});

test('legenda de hoje usa a copy e a URL da página de hoje', () => {
  const events = [
    event('2026-12-11T19:00:00', 'Forró do Mercado'),
    event('2026-12-11T21:00:00', 'Show da Praia'),
  ];
  const caption = buildCaption({
    events,
    siteUrl: 'https://agenda.maceio.br',
    copy: TODAY_COPY,
    label: 'Sexta, 11 de dezembro',
  });

  assert.match(caption.text, /^🎭 ROLA HOJE EM MACEIÓ\nSexta, 11 de dezembro · 2 eventos/);
  assert.match(caption.text, /agenda\.maceio\.br\/eventos-hoje\//);
  assert.match(caption.text, /#Hoje/);
  assert.doesNotMatch(caption.text, /fim de semana/i);
  assert.equal(caption.included, 2);
});

test('duas sessões do mesmo evento no mesmo dia ficam em linhas separadas', () => {
  const sessions = [
    event('2026-12-11T16:00:00', 'Sessão única'),
    event('2026-12-11T20:00:00', 'Sessão única'),
  ];

  const caption = buildCaption({
    events: sessions,
    siteUrl: 'https://agenda.maceio.br',
    copy: TODAY_COPY,
    label: 'Sexta, 11 de dezembro',
  });
  const lines = caption.text.split('\n').filter((line) => line.startsWith('• '));

  assert.equal(lines.length, 2);
  assert.equal((caption.text.match(/Sessão única/g) || []).length, 2);
  assert.match(caption.text, /• 11\/12 16h Sessão única/);
  assert.match(caption.text, /• 11\/12 20h Sessão única/);
});

test('alt text da capa e da contra capa não fala em fim de semana', () => {
  const cover = coverAltText({
    label: 'Sexta, 11 de dezembro',
    count: 8,
    copy: TODAY_COPY,
  });
  assert.match(cover, /Rola hoje em Maceió/);
  assert.match(cover, /8 eventos/);
  assert.ok(cover.length <= ALT_TEXT_MAX_CHARS, `${cover} (${cover.length})`);

  const cta = ctaAltText({ count: 8, siteUrl: 'https://agenda.maceio.br', copy: TODAY_COPY });
  assert.match(cta, /QR code/);
  assert.match(cta, /agenda\.maceio\.br\/eventos-hoje\//);
  assert.match(cta, /8 eventos/);
  assert.ok(cta.length <= ALT_TEXT_MAX_CHARS, `${cta} (${cta.length})`);
  assert.doesNotMatch(cover, /fim de semana/i);
  assert.doesNotMatch(cta, /fim de semana/i);
});

test('config de hoje não mescla sessões e aponta a janela para o dia', () => {
  const events = [
    event('2026-12-11T16:00:00', 'Sessão única'),
    event('2026-12-11T20:00:00', 'Sessão única'),
  ];

  assert.equal(todayConfig.mergeRepeated, false);

  const selection = todayConfig.select(events, NOON);
  assert.equal(selection.candidates.length, 2);
  assert.equal(selection.sourceCount, 2);

  assert.equal(todayConfig.label(selection.candidates, NOON), 'Sexta, 11 de dezembro');
  assert.deepEqual(todayConfig.windowDates(selection.candidates, NOON), {
    start: '2026-12-11',
    end: '2026-12-11',
  });
  assert.equal(todayConfig.outputDate(selection.candidates, NOON), '2026-12-11');
});

test('agendaUrl segue a rota da copy', () => {
  assert.equal(
    agendaUrl('https://agenda.maceio.br/', TODAY_COPY),
    'https://agenda.maceio.br/eventos-hoje/',
  );
});
