import assert from 'node:assert/strict';
import test from 'node:test';

import { listEvents, updateEvent } from '../../admin/server/events.mjs';
import { readMutableData } from '../../admin/server/repo.mjs';
import { isGenericAddress, isPoorTitle } from '../../admin/server/review.mjs';
import { BASE_EVENTS, FIXED_NOW, createFixture, desiredEventTwo } from './helpers.mjs';

test('admin revisão: título ruim e endereço genérico', () => {
  for (const title of ['', 'construiu uma trajetória', 'A semana chegou!!', 'x'.repeat(71)]) {
    assert.equal(isPoorTitle(title), true, title);
  }
  for (const title of ['É HOJE!', '20 Anos no Rex Bar', 'Forró da Fê, Wado & Ed']) {
    assert.equal(isPoorTitle(title), false, title);
  }
  for (const address of ['', null, 'Maceió - AL', 'Maceió/AL', 'Maceió, Alagoas, Brasil']) {
    assert.equal(isGenericAddress(address), true, String(address));
  }
  for (const address of ['Rua A, Maceió - AL', 'Jaraguá, Maceió - AL']) {
    assert.equal(isGenericAddress(address), false, address);
  }
});

test('admin revisão: a fila traz os motivos e esvazia quando o evento é corrigido', (t) => {
  const base = BASE_EVENTS[1];
  const fixture = createFixture({
    events: [
      { ...base, id: 'endereco', title: 'Sem endereço', address: 'Maceió - AL' },
      { ...base, id: 'sem-horario', title: 'Só sem horário', date: '2027-01-13' },
      { ...base, id: 'passado', title: 'passado!!', date: '2027-01-02' },
      { ...base, id: 'oculto', title: 'oculto!!', date: '2027-01-14' },
      {
        ...base,
        id: 'ano',
        title: 'Ano errado',
        date: '2026-01-20',
        thumbnail: '/images/instagram/2027-01-03-perfil-1.jpg',
      },
    ],
    'src/data/hidden-event-ids.json': ['oculto'],
  });
  t.after(() => fixture.cleanup());
  const queue = () => listEvents(fixture.root, { filter: 'review', now: FIXED_NOW });

  const before = queue();
  assert.equal(before.today, '2027-01-05');
  assert.equal(before.counts.review, 2);
  assert.deepEqual(
    before.items.map((item) => [item.id, item.review]),
    [
      ['ano', ['suspicious-year']],
      ['endereco', ['generic-address']],
    ],
  );

  updateEvent(fixture.root, 'endereco', desiredEventTwo({ title: 'Sem endereço' }), {
    version: readMutableData(fixture.root).version,
    now: FIXED_NOW,
  });
  assert.deepEqual(queue().items.map((item) => item.id), ['ano']);
});
