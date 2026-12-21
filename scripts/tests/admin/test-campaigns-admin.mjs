import assert from 'node:assert/strict';
import test from 'node:test';

import { deleteCampaign, getCampaignsState } from '../../admin/server/campaigns.mjs';
import {
  getEvent,
  listEvents,
  simulateEventPatch,
  suggestDate,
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
} from './helpers.mjs';

const FILE = 'src/data/sponsored-campaigns.json';
const OVERRIDES = 'src/data/event-overrides.json';

function save(fixture, id, desired, change, now = FIXED_NOW) {
  return updateEvent(fixture.root, id, desired, {
    campaign: change,
    version: readMutableData(fixture.root).version,
    now,
  });
}

/** Campos acusados ao tentar salvar; falha se a gravação passar. */
function rejectedFields(fixture, id, desired, change) {
  let fields = null;
  assert.throws(
    () => save(fixture, id, desired, change),
    (error) => {
      assert.equal(error.status, 400);
      fields = error.details.fields.map((item) => item.field);
      return true;
    },
  );
  return fields;
}

test('admin patrocínio: evento e campanha são gravados num só Salvar', (t) => {
  const fixture = createFixture();
  t.after(() => fixture.cleanup());

  const saved = save(fixture, 'ev-1', desiredEvent({ location: 'Novo Local' }), {
    action: 'create',
    campaign: campaign({ eventIds: [] }),
  });
  assert.deepEqual(saved.changedFiles, [OVERRIDES, FILE]);
  // O próprio evento entra na campanha mesmo que a tela não o envie.
  assert.deepEqual(fixture.readData(FILE), [campaign()]);
  assert.deepEqual(fixture.readData(OVERRIDES), { 'ev-1': { location: 'Novo Local' } });

  assert.deepEqual(saved.event.sponsorship, {
    campaignId: 'marca-2027-01',
    sponsor: 'Marca Local',
    start: '2027-01-01',
    end: '2027-01-31',
  });
  assert.equal(saved.event.status.featured, true);
  assert.equal(saved.event.campaigns[0].status, 'active');
  assert.equal(saved.event.campaigns[0].events[0].title, 'Evento Um');
  assert.deepEqual(saved.notices, []);
});

test('admin patrocínio: um lado inválido não grava nenhum, e os erros voltam juntos', (t) => {
  const fixture = createFixture();
  t.after(() => fixture.cleanup());
  const { version } = readMutableData(fixture.root);

  // Só a campanha inválida.
  assert.deepEqual(
    rejectedFields(fixture, 'ev-1', desiredEvent({ location: 'Novo Local' }), {
      action: 'create',
      campaign: campaign({
        id: 'Marca X',
        sponsor: '',
        start: '2027-02-01',
        placements: ['outdoor'],
        instagramMediaIds: ['abc'],
      }),
    }).sort(),
    [
      'campaign.end',
      'campaign.id',
      'campaign.instagramMediaIds',
      'campaign.placements',
      'campaign.sponsor',
    ],
  );
  // Só o evento inválido.
  assert.deepEqual(
    rejectedFields(fixture, 'ev-1', desiredEvent({ date: 'x' }), {
      action: 'create',
      campaign: campaign(),
    }),
    ['date'],
  );
  // Os dois.
  assert.deepEqual(
    rejectedFields(fixture, 'ev-1', desiredEvent({ date: 'x' }), {
      action: 'create',
      campaign: campaign({ start: '', end: '' }),
    }),
    ['date', 'campaign.start', 'campaign.end'],
  );
  assert.equal(readMutableData(fixture.root).version, version);

  const simulated = simulateEventPatch(fixture.root, 'ev-1', desiredEvent({ date: '2027-01-20' }), {
    campaign: { action: 'create', campaign: campaign({ sponsor: '' }) },
    now: FIXED_NOW,
  });
  assert.equal(simulated.valid, false);
  assert.deepEqual(simulated.errors.map((item) => item.field), ['campaign.sponsor']);
  // A prévia do evento não depende de a campanha estar completa.
  assert.equal(simulated.event.datePart, '2027-01-20');
});

test('admin patrocínio: edita sem renomear, inclui, retira e exclui', (t) => {
  const fixture = createFixture({ [FILE]: [campaign()] });
  t.after(() => fixture.cleanup());

  save(fixture, 'ev-1', desiredEvent(), {
    action: 'update',
    id: 'marca-2027-01',
    campaign: campaign({ id: 'outro-id', sponsor: 'Marca Nova' }),
  });
  assert.deepEqual(fixture.readData(FILE), [campaign({ sponsor: 'Marca Nova' })]);

  const attached = save(fixture, 'ev-2', desiredEventTwo(), {
    action: 'attach',
    id: 'marca-2027-01',
  });
  assert.deepEqual(fixture.readData(FILE)[0].eventIds, ['ev-1', 'ev-2']);
  assert.equal(attached.event.campaigns[0].events.length, 2);

  save(fixture, 'ev-1', desiredEvent(), { action: 'detach', id: 'marca-2027-01' });
  assert.deepEqual(fixture.readData(FILE)[0].eventIds, ['ev-2']);

  // O último evento não sai sozinho: a tela confirma a exclusão da campanha.
  assert.deepEqual(
    rejectedFields(fixture, 'ev-2', desiredEventTwo(), { action: 'detach', id: 'marca-2027-01' }),
    ['campaign'],
  );
  save(fixture, 'ev-2', desiredEventTwo(), { action: 'delete', id: 'marca-2027-01' });
  assert.deepEqual(fixture.readData(FILE), []);
});

test('admin patrocínio: recusa id repetido e ações sobre campanha que não é do evento', (t) => {
  const fixture = createFixture({ [FILE]: [campaign()] });
  t.after(() => fixture.cleanup());

  const cases = [
    [{ action: 'create', campaign: campaign() }, 'campaign.id'],
    [{ action: 'update', id: 'marca-2027-01', campaign: campaign() }, 'campaign'],
    [{ action: 'detach', id: 'marca-2027-01' }, 'campaign'],
    [{ action: 'delete', id: 'marca-2027-01' }, 'campaign'],
    [{ action: 'attach', id: 'nao-existe' }, 'campaign'],
    [{ action: 'renomear', id: 'marca-2027-01' }, 'campaign'],
    ['texto', 'campaign'],
  ];
  for (const [change, field] of cases) {
    assert.deepEqual(rejectedFields(fixture, 'ev-2', desiredEventTwo(), change), [field]);
  }
  assert.deepEqual(
    rejectedFields(fixture, 'ev-1', desiredEvent(), { action: 'attach', id: 'marca-2027-01' }),
    ['campaign'],
  );
  assert.deepEqual(fixture.readData(FILE), [campaign()]);
});

test('admin patrocínio: retirar da campanha e ocultar cabem no mesmo Salvar', (t) => {
  const shared = campaign({ eventIds: ['ev-1', 'ev-2'] });
  const fixture = createFixture({ [FILE]: [shared] });
  t.after(() => fixture.cleanup());

  assert.throws(
    () => save(fixture, 'ev-1', desiredEvent({ hidden: true })),
    (error) => error.details.warnings.length === 1,
  );
  assert.deepEqual(fixture.readData(FILE), [shared]);

  const saved = save(fixture, 'ev-1', desiredEvent({ hidden: true }), {
    action: 'detach',
    id: 'marca-2027-01',
  });
  assert.equal(saved.event.status.hidden, true);
  assert.deepEqual(fixture.readData('src/data/hidden-event-ids.json'), ['ev-1']);
  assert.deepEqual(fixture.readData(FILE)[0].eventIds, ['ev-2']);

  // O contrário também é barrado: patrocinar e ocultar ao mesmo tempo.
  assert.throws(
    () =>
      save(fixture, 'ev-2', desiredEventTwo({ hidden: true }), {
        action: 'create',
        campaign: campaign({ id: 'outra', eventIds: ['ev-2'] }),
      }),
    (error) => error.details.warnings.length === 2,
  );
});

test('admin patrocínio: evento oculto segue acessível pelo filtro Patrocinados', (t) => {
  const fixture = createFixture({
    [FILE]: [campaign()],
    'src/data/hidden-event-ids.json': ['ev-1'],
  });
  t.after(() => fixture.cleanup());

  const list = listEvents(fixture.root, { filter: 'sponsored', now: FIXED_NOW });
  assert.deepEqual(list.items.map((item) => item.id), ['ev-1']);
  assert.equal(list.counts.sponsored, 1);
  const { notices } = getEvent(fixture.root, 'ev-1', { now: FIXED_NOW });
  assert.deepEqual(notices.map((item) => item.code), ['sponsored-not-listed']);
  assert.match(notices[0].message, /oculto/);
});

test('admin patrocínio: erro antigo em outra campanha não bloqueia, nem ao mudar de posição', (t) => {
  // Campanha em andamento cujo evento saiu da coleta: já inválida no arquivo.
  const broken = campaign({ id: 'quebrada', eventIds: ['sumiu'] });
  const fixture = createFixture({ [FILE]: [campaign(), broken] });
  t.after(() => fixture.cleanup());

  const state = getCampaignsState(fixture.root, { now: FIXED_NOW });
  assert.equal(state.errors.length, 1);
  assert.deepEqual(state.campaigns.map((item) => item.orphan), [false, true]);

  // Excluir a primeira desloca a quebrada de #1 para #0 na mensagem de erro.
  save(fixture, 'ev-1', desiredEvent(), { action: 'delete', id: 'marca-2027-01' });
  assert.deepEqual(fixture.readData(FILE), [broken]);

  assert.throws(
    () => deleteCampaign(fixture.root, 'quebrada', { version: 'velha', now: FIXED_NOW }),
    (error) => error.status === 409,
  );
  const { version } = readMutableData(fixture.root);
  assert.throws(
    () => deleteCampaign(fixture.root, 'nao-existe', { version, now: FIXED_NOW }),
    (error) => error.status === 404,
  );
  deleteCampaign(fixture.root, 'quebrada', { version, now: FIXED_NOW });
  assert.deepEqual(fixture.readData(FILE), []);
});

test('admin patrocínio: campanha gravada com id absorvido vale para o evento atual', (t) => {
  const events = structuredClone(BASE_EVENTS);
  events[1].mergedIds = ['ev-antigo'];
  const fixture = createFixture({
    events,
    [FILE]: [campaign({ eventIds: ['ev-1', 'ev-antigo'] })],
  });
  t.after(() => fixture.cleanup());

  const { event } = getEvent(fixture.root, 'ev-2', { now: FIXED_NOW });
  assert.deepEqual(event.campaigns[0].events.map((item) => item.title), ['Evento Um', 'Evento Dois']);
  save(fixture, 'ev-2', desiredEventTwo(), { action: 'detach', id: 'marca-2027-01' });
  assert.deepEqual(fixture.readData(FILE)[0].eventIds, ['ev-1']);
});

test('admin patrocínio: ano errado na coleta (caso Lopana) avisa e a correção põe no ar', (t) => {
  const now = new Date('2026-12-21T15:00:00Z');
  const event = {
    ...BASE_EVENTS[1],
    id: 'ig-lopana',
    title: 'Alto Verão Lopana',
    date: '2025-12-25',
    thumbnail: '/images/instagram/2026-12-19-lopanamcz-4055701051405955105.jpg',
  };
  const lopana = campaign({
    id: 'teste-2026-12',
    eventIds: ['ig-lopana'],
    start: '2026-12-21',
    end: '2026-12-22',
  });
  const fixture = createFixture({ events: [event], [FILE]: [lopana] });
  t.after(() => fixture.cleanup());

  const before = getEvent(fixture.root, 'ig-lopana', { now });
  assert.ok(before.event.sponsorship);
  assert.equal(before.event.status.upcoming, false);
  assert.equal(before.event.suggestedDate, '2026-12-25');
  assert.deepEqual(before.notices.map((item) => item.code), ['sponsored-past', 'suspicious-year']);
  assert.equal(listEvents(fixture.root, { filter: 'upcoming', now }).total, 0);

  // O aviso não bloqueia: registrar campanha retroativa é legítimo.
  const desired = desiredEventTwo({ title: event.title, date: event.date });
  const retro = save(
    fixture,
    'ig-lopana',
    desired,
    { action: 'update', id: 'teste-2026-12', campaign: { ...lopana, sponsor: 'Outra' } },
    now,
  );
  assert.deepEqual(retro.notices.map((item) => item.code), ['sponsored-past', 'suspicious-year']);

  const fixed = save(fixture, 'ig-lopana', { ...desired, date: '2026-12-25' }, undefined, now);
  assert.deepEqual(fixed.notices, []);
  assert.equal(fixed.event.suggestedDate, null);
  const upcoming = listEvents(fixture.root, { filter: 'upcoming', now });
  assert.deepEqual(upcoming.items.map((item) => item.id), ['ig-lopana']);
  assert.equal(upcoming.items[0].sponsorship.sponsor, 'Outra');
});

test('admin patrocínio: ano sugerido segue o limite de 30 dias da coleta', () => {
  assert.equal(suggestDate('2025-12-25', '2026-12-19'), '2026-12-25');
  // Janeiro anunciado em dezembro cai no ano seguinte ao do post.
  assert.equal(suggestDate('2026-01-05', '2026-12-19'), '2027-01-05');
  assert.equal(suggestDate('2026-11-19', '2026-12-19'), null, '30 dias ainda é plausível');
  assert.equal(suggestDate('2027-01-05', '2026-12-19'), null);
  assert.equal(suggestDate('2024-02-29', '2026-02-20'), null, '29/02 não existe em 2026/2027');
  assert.equal(suggestDate('2025-12-25', null), null);
});
