import test from 'node:test';
import assert from 'node:assert/strict';

import {
  detectCategory,
  extractDate,
  extractPrice,
  extractTime,
  parseCaption,
} from './lib/caption-parser.js';
import { dedupeEvents, pruneEvents } from './lib/normalize.js';

const maikai = {
  username: 'maikaimaceio',
  category: 'BARZINHO',
  name: 'Maikai Maceió',
  defaultLocation: 'Maikai',
  defaultAddress: 'Av. Eng. Paulo Brandão Nogueira - Jatiúca, Maceió - AL',
};

const boteco = {
  username: 'botecolugarnenhum',
  category: 'BARZINHO',
  name: 'Boteco Lugar Nenhum',
  defaultLocation: 'Boteco Lugar Nenhum',
  defaultAddress: 'Maceió - AL',
};

test('extrai data relativa, horário, título e categoria de um post do Maikai', () => {
  const result = parseCaption(
    {
      id: '4039952374576925771',
      timestamp: '2026-11-27T22:52:02.000Z',
      locationName: 'MAIKAI',
      url: 'https://www.instagram.com/p/DU8gy3aDjzz/',
      caption:
        'SEXTOU NO MAIKAI! 🎶\n\nO sábado é de pagode, forró e muita resenha no Tooomaaa! Hoje às 21h tem...',
    },
    maikai,
  );

  assert.equal(result.needsGemini, false);
  assert.equal(result.events.length, 1);

  const event = result.events[0];
  assert.equal(event.date, '2026-11-27T21:00:00');
  assert.equal(event.time, '21:00');
  assert.equal(event.category, 'PAGODE');
  assert.equal(event.location, 'MAIKAI');
  assert.match(event.title, /^SEXTOU NO MAIKAI/);
  assert.equal(event.price, null);
  assert.equal(event.priceNote, 'Consulte');
});

test('resolve "Domingooo" para o próximo domingo', () => {
  const result = parseCaption(
    {
      id: '4040375386230865848',
      timestamp: '2026-11-28T12:51:43.000Z',
      locationName: 'Boteco Lugar Nenhum',
      caption:
        'Domingooo é aquela delícia de dia onde eu tenho um PAGODINHO e um SAMBA RAIZ',
    },
    boteco,
  );

  assert.equal(result.needsGemini, false);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].date, '2026-11-29');
  assert.equal(result.events[0].category, 'PAGODE');
  assert.match(result.events[0].title, /^Domingooo/);
});

test('marca como needsGemini quando não encontra data', () => {
  const result = parseCaption(
    {
      id: '4037749596773377313',
      timestamp: '2026-11-24T21:56:29.000Z',
      locationName: 'MAIKAI',
      caption:
        '10 dias pro clima da Varandinha do Maikai, especial demais com @diggoficial, @cantor',
    },
    maikai,
  );

  assert.equal(result.needsGemini, true);
  assert.equal(result.reason, 'missing-date');
});

test('extrai data explícita, horário, preço e categoria de teatro', () => {
  const result = parseCaption(
    {
      id: 'teatro-1',
      timestamp: '2026-11-24T12:00:00.000Z',
      caption:
        'Sexta, 28/11, às 20h30, show com Banda X no Teatro Deodoro. Ingressos R$ 40.',
    },
    { ...maikai, category: 'SHOW' },
  );

  assert.equal(result.needsGemini, false);
  const event = result.events[0];
  assert.equal(event.date, '2026-11-28T20:30:00');
  assert.equal(event.time, '20:30');
  assert.equal(event.price, 40);
  assert.equal(event.category, 'TEATRO');
  assert.match(event.title, /Banda X/);
});

test('reconhece entrada franca e exposição', () => {
  const result = parseCaption(
    {
      id: 'expo-1',
      timestamp: '2026-11-25T12:00:00.000Z',
      caption: 'Entrada franca, dia 05/12 às 19h, exposição no Centro Cultural.',
    },
    { ...maikai, category: 'SHOW' },
  );

  assert.equal(result.needsGemini, false);
  const event = result.events[0];
  assert.equal(event.date, '2026-12-05T19:00:00');
  assert.equal(event.category, 'EXPOSICAO');
  assert.equal(event.price, null);
  assert.equal(event.priceNote, null);
});

test('usa o menor lote e cria priceNote', () => {
  const result = parseCaption(
    {
      id: 'lotes-1',
      timestamp: '2026-11-25T12:00:00.000Z',
      caption: 'Show dia 12/12 às 21h. Lote 1 R$ 30, lote 2 R$ 40.',
    },
    maikai,
  );

  assert.equal(result.needsGemini, false);
  const event = result.events[0];
  assert.equal(event.price, 30);
  assert.match(event.priceNote, /^A partir de/);
});

test('pede Gemini quando a legenda só aponta para o flyer', () => {
  const result = parseCaption(
    {
      id: 'flyer-1',
      timestamp: '2026-11-25T12:00:00.000Z',
      caption: 'Confira a programação no flyer!',
    },
    maikai,
  );

  assert.equal(result.needsGemini, true);
  assert.equal(result.reason, 'missing-date');
});

test('ignora saudação sem evento', () => {
  const result = parseCaption(
    {
      id: 'greeting-1',
      timestamp: '2026-11-25T12:00:00.000Z',
      caption: 'Bom dia!',
    },
    maikai,
  );

  assert.equal(result.needsGemini, false);
  assert.equal(result.events.length, 0);
  assert.equal(result.reason, 'no-event-signal');
});

test('helpers de data, horário, preço e categoria', () => {
  assert.equal(extractDate('dia 05/12', '2026-11-30')?.date, '2026-12-05');
  assert.equal(extractTime('sexta as 21h30') , '21:30');
  assert.deepEqual(extractPrice('entrada franca'), { price: null, priceNote: null });
  assert.equal(detectCategory('peca de teatro', 'SHOW'), 'TEATRO');
});

test('deduplica mantendo o evento mais completo', () => {
  const events = [
    {
      id: 'a',
      title: 'Show X',
      date: '2026-12-01T20:00:00',
      location: 'Local',
      description: 'Descrição completa do evento',
      time: '20:00',
      price: 30,
      address: 'Rua 1',
      thumbnail: '/images/instagram/a.jpg',
    },
    {
      id: 'b',
      title: 'Show X',
      date: '2026-12-01',
      location: 'Local',
      description: '',
      time: null,
      price: null,
      address: '',
      thumbnail: '',
    },
  ];

  const deduped = dedupeEvents(events);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].id, 'a');
});

test('remove eventos antigos', () => {
  const pruned = pruneEvents(
    [{ date: '2099-01-01' }, { date: '2000-01-01' }],
    2,
  );
  assert.equal(pruned.length, 1);
  assert.equal(pruned[0].date, '2099-01-01');
});

test('mantém título com dia da semana e extrai o local da linha com 📍', () => {
  const choro = {
    username: 'rodadechorodealagoas',
    category: 'SHOW',
    name: 'Roda de Choro de Alagoas',
    defaultLocation: 'rodadechorodealagoas',
    defaultAddress: 'Maceió - AL',
  };

  const result = parseCaption(
    {
      id: '4046814471038099926',
      timestamp: '2026-12-07T10:04:59.000Z',
      url: 'https://www.instagram.com/p/DgpLFIKIuHW/',
      caption:
        '☀️🎶 DOMINGO TEM CHORO NA PRAÇA!\n\n' +
        'No dia 13 de dezembro, a Roda de Choro de Alagoas convida você para uma manhã especial de música, alegria e celebração da cultura brasileira!\n\n' +
        '📅 Domingo, 13 de dezembro\n⏰ Das 9h às 12h\n📍 Praça das Aroeiras – Ponta Verde, Maceió.\n\n' +
        '#RodaDeChoroDeAlagoas #ChoroNaPraça',
    },
    choro,
  );

  assert.equal(result.needsGemini, false);
  const event = result.events[0];
  assert.equal(event.date, '2026-12-13T09:00:00');
  assert.equal(event.time, '09:00');
  assert.equal(event.location, 'Praça das Aroeiras – Ponta Verde, Maceió');
  assert.match(event.title, /^DOMINGO TEM CHORO NA PRAÇA/);
});

