import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  getEvent,
  listEvents,
  simulateEventPatch,
  updateEvent,
} from '../../admin/server/events.mjs';
import { readMutableData } from '../../admin/server/repo.mjs';
import {
  BASE_EVENTS,
  FIXED_NOW,
  campaign,
  createFixture,
  desiredEvent,
  desiredEventTwo,
  readFixtureFile,
} from './helpers.mjs';

function versionOf(root) {
  return readMutableData(root).version;
}

test('admin eventos: lista classifica ativos, fora de Maceió e duplicados', (t) => {
  const fixture = createFixture();
  t.after(() => fixture.cleanup());

  const result = listEvents(fixture.root, { filter: 'all', now: FIXED_NOW });
  const byId = new Map(result.items.map((item) => [item.id, item]));

  assert.equal(byId.get('ev-1').status.reason, 'active');
  assert.equal(byId.get('ev-1').status.appears, true);
  assert.equal(byId.get('ev-3').status.reason, 'outside');
  assert.equal(byId.get('ev-4').status.reason, 'duplicate');
  assert.equal(byId.get('ev-4').status.deduped, true);

  const upcoming = listEvents(fixture.root, { filter: 'upcoming', now: FIXED_NOW });
  assert.deepEqual(upcoming.items.map((item) => item.id).sort(), ['ev-1', 'ev-2']);

  const outside = listEvents(fixture.root, { filter: 'outside', now: FIXED_NOW });
  assert.deepEqual(outside.items.map((item) => item.id), ['ev-3']);

  const search = listEvents(fixture.root, { filter: 'all', q: 'teatro dois', now: FIXED_NOW });
  assert.deepEqual(search.items.map((item) => item.id), ['ev-2']);
});

test('admin eventos: corrigir e restaurar local, endereço e ingresso grava somente o override', (t) => {
  const fixture = createFixture();
  t.after(() => fixture.cleanup());
  const beforeRaw = readFixtureFile(fixture.root, 'src/data/instagram-events.json');

  const saved = updateEvent(
    fixture.root,
    'ev-1',
    desiredEvent({
      location: 'Novo Local',
      address: 'Rua Nova, 10 - Maceió - AL',
      ticketUrl: null,
    }),
    { version: versionOf(fixture.root), now: FIXED_NOW },
  );

  assert.deepEqual(saved.changedFiles, ['src/data/event-overrides.json']);
  assert.equal(saved.event.current.location, 'Novo Local');
  assert.equal(saved.event.current.ticketUrl, null);
  assert.equal(saved.event.flags.location, true);
  assert.equal(saved.event.flags.ticketUrl, true);

  assert.deepEqual(fixture.readData('src/data/event-overrides.json'), {
    'ev-1': {
      location: 'Novo Local',
      address: 'Rua Nova, 10 - Maceió - AL',
      ticketUrl: null,
    },
  });
  assert.equal(readFixtureFile(fixture.root, 'src/data/instagram-events.json'), beforeRaw);

  // Restaurar os três campos remove o registro inteiro.
  const restored = updateEvent(
    fixture.root,
    'ev-1',
    desiredEvent(),
    { version: saved.version, now: FIXED_NOW },
  );
  assert.deepEqual(fixture.readData('src/data/event-overrides.json'), {});
  assert.deepEqual(restored.changedFiles, ['src/data/event-overrides.json']);
  assert.equal(restored.event.flags.location, false);
});

test('admin eventos: data/hora salva o par canônico, incluindo “sem horário”', (t) => {
  const fixture = createFixture();
  t.after(() => fixture.cleanup());

  const changed = updateEvent(
    fixture.root,
    'ev-1',
    desiredEvent({ date: '2027-02-03', time: '19:30' }),
    { version: versionOf(fixture.root), now: FIXED_NOW },
  );
  assert.deepEqual(fixture.readData('src/data/event-overrides.json')['ev-1'], {
    date: '2027-02-03',
    time: '19:30',
  });
  assert.equal(changed.event.current.date, '2027-02-03');
  assert.equal(changed.event.current.time, '19:30');

  // Evento cuja data original tem horário embutido: “sem horário” precisa
  // gravar data pura + time null para não reaproveitar o horário do ISO.
  const noTime = updateEvent(
    fixture.root,
    'ev-1',
    desiredEvent({ date: '2027-02-03', time: null }),
    { version: changed.version, now: FIXED_NOW },
  );
  assert.deepEqual(fixture.readData('src/data/event-overrides.json')['ev-1'], {
    date: '2027-02-03',
    time: null,
  });
  assert.equal(noTime.event.current.time, null);

  // Restaurar data/hora originais remove o par.
  updateEvent(
    fixture.root,
    'ev-1',
    desiredEvent(),
    { version: noTime.version, now: FIXED_NOW },
  );
  assert.deepEqual(fixture.readData('src/data/event-overrides.json'), {});
});

test('admin eventos: título, descrição, nota e categoria usam os mapas de curadoria', (t) => {
  const fixture = createFixture();
  t.after(() => fixture.cleanup());

  const saved = updateEvent(
    fixture.root,
    'ev-2',
    desiredEventTwo({
      title: 'Evento Dois — Título Editorial',
      description: 'Descrição editorial própria.',
      note: 'Nota interna da curadoria.',
      categoryOverride: 'DANCA',
    }),
    { version: versionOf(fixture.root), now: FIXED_NOW },
  );

  assert.deepEqual(fixture.readData('src/data/editorial-titles.json'), {
    'ev-2': 'Evento Dois — Título Editorial',
  });
  assert.deepEqual(fixture.readData('src/data/editorial-descriptions.json'), {
    'ev-2': 'Descrição editorial própria.',
  });
  assert.deepEqual(fixture.readData('src/data/editorial-notes.json'), {
    'ev-2': 'Nota interna da curadoria.',
  });
  assert.deepEqual(fixture.readData('src/data/category-overrides.json'), {
    'ev-2': 'DANCA',
  });
  assert.equal(saved.event.current.effectiveCategory, 'DANCA');
  assert.equal(saved.event.current.title, 'Evento Dois — Título Editorial');

  // Textos iguais aos originais removem os overrides; categoria vazia também.
  updateEvent(
    fixture.root,
    'ev-2',
    desiredEventTwo({ note: '' }),
    { version: saved.version, now: FIXED_NOW },
  );
  assert.deepEqual(fixture.readData('src/data/editorial-titles.json'), {});
  assert.deepEqual(fixture.readData('src/data/editorial-descriptions.json'), {});
  assert.deepEqual(fixture.readData('src/data/editorial-notes.json'), {});
  assert.deepEqual(fixture.readData('src/data/category-overrides.json'), {});
});

test('admin eventos: ocultar grava hidden-event-ids e bloqueia evento de campanha em andamento', (t) => {
  const fixture = createFixture({ 'src/data/sponsored-campaigns.json': [campaign()] });
  t.after(() => fixture.cleanup());

  const detail = getEvent(fixture.root, 'ev-1', { now: FIXED_NOW }).event;
  assert.deepEqual(detail.sponsorship, {
    campaignId: 'marca-2027-01',
    sponsor: 'Marca Local',
    start: '2027-01-01',
    end: '2027-01-31',
  });
  assert.equal(detail.campaigns[0].status, 'active');

  assert.throws(
    () =>
      updateEvent(fixture.root, 'ev-1', desiredEvent({ hidden: true }), {
        version: versionOf(fixture.root),
        now: FIXED_NOW,
      }),
    (error) => {
      assert.equal(error.status, 400);
      assert.ok(error.details.warnings.some((warning) => warning.includes('marca-2027-01')));
      return true;
    },
  );
  assert.deepEqual(fixture.readData('src/data/hidden-event-ids.json'), []);

  // Campanha encerrada não bloqueia.
  const ended = updateEvent(fixture.root, 'ev-1', desiredEvent({ hidden: true }), {
    version: versionOf(fixture.root),
    now: new Date('2027-02-10T15:00:00Z'),
  });
  assert.deepEqual(ended.changedFiles, ['src/data/hidden-event-ids.json']);
  updateEvent(fixture.root, 'ev-1', desiredEvent({ hidden: false }), {
    version: ended.version,
    now: FIXED_NOW,
  });

  // Ocultar um evento sem patrocínio funciona e é reversível.
  const hidden = updateEvent(
    fixture.root,
    'ev-2',
    desiredEventTwo({ hidden: true }),
    { version: versionOf(fixture.root), now: FIXED_NOW },
  );
  assert.deepEqual(fixture.readData('src/data/hidden-event-ids.json'), ['ev-2']);
  assert.equal(hidden.event.status.hidden, true);

  updateEvent(
    fixture.root,
    'ev-2',
    desiredEventTwo({ hidden: false }),
    { version: hidden.version, now: FIXED_NOW },
  );
  assert.deepEqual(fixture.readData('src/data/hidden-event-ids.json'), []);
});

test('admin eventos: destaque manual entra e sai de featured-event-ids', (t) => {
  const fixture = createFixture();
  t.after(() => fixture.cleanup());

  const saved = updateEvent(fixture.root, 'ev-2', desiredEventTwo({ featured: true }), {
    version: versionOf(fixture.root),
    now: FIXED_NOW,
  });
  assert.deepEqual(saved.changedFiles, ['src/data/featured-event-ids.json']);
  assert.deepEqual(fixture.readData('src/data/featured-event-ids.json'), ['ev-2']);
  assert.equal(saved.event.status.featured, true);
  assert.equal(saved.event.current.featured, true);

  updateEvent(fixture.root, 'ev-2', desiredEventTwo({ featured: false }), {
    version: saved.version,
    now: FIXED_NOW,
  });
  assert.deepEqual(fixture.readData('src/data/featured-event-ids.json'), []);
});

test('admin eventos: estilo de dança grava override e valida estilos', (t) => {
  const fixture = createFixture({
    'src/data/category-overrides.json': { 'ev-2': 'DANCA' },
  });
  t.after(() => fixture.cleanup());

  const saved = updateEvent(
    fixture.root,
    'ev-2',
    desiredEventTwo({ categoryOverride: 'DANCA', dance: { styles: ['FORRO'], format: 'AULA' } }),
    { version: versionOf(fixture.root), now: FIXED_NOW },
  );
  assert.deepEqual(saved.changedFiles, ['src/data/dance-style-overrides.json']);
  assert.deepEqual(fixture.readData('src/data/dance-style-overrides.json'), {
    'ev-2': { styles: ['FORRO'], format: 'AULA' },
  });
  assert.deepEqual(saved.event.current.dance, { styles: ['FORRO'], format: 'AULA' });

  // Igual ao original (sem estilo, sem formato) remove a chave.
  updateEvent(
    fixture.root,
    'ev-2',
    desiredEventTwo({ categoryOverride: 'DANCA', dance: { styles: [], format: null } }),
    { version: saved.version, now: FIXED_NOW },
  );
  assert.deepEqual(fixture.readData('src/data/dance-style-overrides.json'), {});

  assert.throws(
    () =>
      updateEvent(
        fixture.root,
        'ev-2',
        desiredEventTwo({ categoryOverride: 'DANCA', dance: { styles: ['TANGO'], format: 'RAVE' } }),
        { version: versionOf(fixture.root), now: FIXED_NOW },
      ),
    (error) => error.status === 400 && error.details.fields.some((item) => item.field === 'dance'),
  );
});

test('admin eventos: curadoria gravada sob id absorvido (mergedIds) é lida e migrada', (t) => {
  const events = structuredClone(BASE_EVENTS);
  events[1].mergedIds = ['ev-antigo'];
  const fixture = createFixture({
    events,
    'src/data/event-overrides.json': { 'ev-antigo': { location: 'Local Antigo' } },
    'src/data/editorial-titles.json': { 'ev-antigo': 'Título Antigo' },
  });
  t.after(() => fixture.cleanup());

  const detail = getEvent(fixture.root, 'ev-2', { now: FIXED_NOW }).event;
  assert.equal(detail.current.location, 'Local Antigo');
  assert.equal(detail.current.title, 'Título Antigo');

  // Mudar só o local migra o override para o id atual; o título fica intacto.
  const saved = updateEvent(
    fixture.root,
    'ev-2',
    desiredEventTwo({ location: 'Local Novo', title: 'Título Antigo' }),
    { version: versionOf(fixture.root), now: FIXED_NOW },
  );
  assert.deepEqual(saved.changedFiles, ['src/data/event-overrides.json']);
  assert.deepEqual(fixture.readData('src/data/event-overrides.json'), {
    'ev-2': { location: 'Local Novo' },
  });
  assert.deepEqual(fixture.readData('src/data/editorial-titles.json'), {
    'ev-antigo': 'Título Antigo',
  });
});

test('admin eventos: gravação preserva o layout de category-overrides', (t) => {
  const layout = '{\n  "ev-1": "SHOW",\n\n  "ev-3": "SHOW"\n}\n';
  const fixture = createFixture();
  t.after(() => fixture.cleanup());
  fs.writeFileSync(path.join(fixture.root, 'src/data/category-overrides.json'), layout);

  updateEvent(fixture.root, 'ev-2', desiredEventTwo({ categoryOverride: 'SHOW' }), {
    version: versionOf(fixture.root),
    now: FIXED_NOW,
  });
  assert.equal(
    readFixtureFile(fixture.root, 'src/data/category-overrides.json'),
    '{\n  "ev-1": "SHOW",\n\n  "ev-3": "SHOW",\n  "ev-2": "SHOW"\n}\n',
  );
});

test('admin eventos: validação bloqueia campos inválidos e versão desatualizada', (t) => {
  const fixture = createFixture();
  t.after(() => fixture.cleanup());

  assert.throws(
    () =>
      updateEvent(
        fixture.root,
        'ev-1',
        desiredEvent({
          location: '   ',
          date: '2027-02-30',
          time: '25:00',
          ticketUrl: 'ftp://exemplo',
          title: '',
          categoryOverride: 'NAO_EXISTE',
        }),
        { version: versionOf(fixture.root), now: FIXED_NOW },
      ),
    (error) => {
      assert.equal(error.status, 400);
      const fields = error.details.fields.map((item) => item.field);
      for (const field of ['location', 'date', 'time', 'ticketUrl', 'title', 'category']) {
        assert.ok(fields.includes(field), `campo ${field} deveria falhar`);
      }
      return true;
    },
  );
  assert.deepEqual(fixture.readData('src/data/event-overrides.json'), {});

  assert.throws(
    () =>
      updateEvent(fixture.root, 'ev-1', desiredEvent(), {
        version: 'versao-antiga',
        now: FIXED_NOW,
      }),
    (error) => error.status === 409,
  );

  assert.throws(
    () => getEvent(fixture.root, 'nao-existe', { now: FIXED_NOW }),
    (error) => error.status === 404,
  );
});

test('admin eventos: simulação informa status/arquivos sem gravar', (t) => {
  const fixture = createFixture();
  t.after(() => fixture.cleanup());
  const before = readFixtureFile(fixture.root, 'src/data/event-overrides.json');

  const result = simulateEventPatch(
    fixture.root,
    'ev-1',
    desiredEvent({ location: 'Local Simulado' }),
    { now: FIXED_NOW },
  );
  assert.equal(result.valid, true);
  assert.deepEqual(result.changedFiles, ['src/data/event-overrides.json']);
  assert.equal(result.event.current.location, 'Local Simulado');
  assert.equal(readFixtureFile(fixture.root, 'src/data/event-overrides.json'), before);

  const invalid = simulateEventPatch(
    fixture.root,
    'ev-1',
    desiredEvent({ date: 'data-ruim' }),
    { now: FIXED_NOW },
  );
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.some((item) => item.field === 'date'));
});
