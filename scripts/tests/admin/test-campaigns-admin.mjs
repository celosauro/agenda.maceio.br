import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createCampaign,
  deleteCampaign,
  getCampaignsState,
  updateCampaign,
} from '../../admin/server/campaigns.mjs';
import { getEvent } from '../../admin/server/events.mjs';
import { readMutableData } from '../../admin/server/repo.mjs';
import { FIXED_NOW, campaign, createFixture } from './helpers.mjs';

const FILE = 'src/data/sponsored-campaigns.json';

function versionOf(root) {
  return readMutableData(root).version;
}

test('admin campanhas: cria, edita e exclui gravando só sponsored-campaigns.json', (t) => {
  const fixture = createFixture();
  t.after(() => fixture.cleanup());

  const created = createCampaign(fixture.root, campaign(), {
    version: versionOf(fixture.root),
    now: FIXED_NOW,
  });
  assert.equal(created.createdId, 'marca-2027-01');
  assert.deepEqual(created.changedFiles, [FILE]);
  assert.deepEqual(fixture.readData(FILE), [campaign()]);
  assert.equal(created.campaigns[0].status, 'active');
  assert.equal(created.campaigns[0].events[0].title, 'Evento Um');
  assert.match(created.campaigns[0].events[0].slug, /^10-01-2027-evento-um$/);

  // O evento passa a ser patrocinado e destaque, como no buildEvents real.
  const event = getEvent(fixture.root, 'ev-1', { now: FIXED_NOW }).event;
  assert.deepEqual(event.sponsorship, { campaignId: 'marca-2027-01', sponsor: 'Marca Local' });
  assert.equal(event.status.featured, true);

  // O id vem da URL: tentar trocar no corpo não renomeia a campanha.
  const updated = updateCampaign(
    fixture.root,
    'marca-2027-01',
    campaign({ id: 'outro-id', eventIds: ['ev-1', 'ev-2'], instagramMediaIds: ['17910829719673947'] }),
    { version: created.version, now: FIXED_NOW },
  );
  assert.deepEqual(fixture.readData(FILE), [
    campaign({ eventIds: ['ev-1', 'ev-2'], instagramMediaIds: ['17910829719673947'] }),
  ]);
  assert.equal(updated.campaigns[0].events.length, 2);

  deleteCampaign(fixture.root, 'marca-2027-01', { version: updated.version, now: FIXED_NOW });
  assert.deepEqual(fixture.readData(FILE), []);
});

test('admin campanhas: validação do test:app bloqueia a gravação', (t) => {
  const fixture = createFixture();
  t.after(() => fixture.cleanup());

  assert.throws(
    () =>
      createCampaign(
        fixture.root,
        campaign({ id: 'Marca X', start: '2027-02-01', placements: ['outdoor'], eventIds: ['nada'] }),
        { version: versionOf(fixture.root), now: FIXED_NOW },
      ),
    (error) => {
      assert.equal(error.status, 400);
      assert.equal(error.details.errors.length, 4, error.details.errors.join('\n'));
      return true;
    },
  );
  assert.deepEqual(fixture.readData(FILE), []);

  createCampaign(fixture.root, campaign(), { version: versionOf(fixture.root), now: FIXED_NOW });
  assert.throws(
    () => createCampaign(fixture.root, campaign(), { version: versionOf(fixture.root), now: FIXED_NOW }),
    (error) => error.status === 400 && error.details.errors[0].includes('já existe'),
  );
  assert.throws(
    () => updateCampaign(fixture.root, 'nao-existe', campaign(), { version: versionOf(fixture.root), now: FIXED_NOW }),
    (error) => error.status === 404,
  );
  assert.throws(
    () => deleteCampaign(fixture.root, 'marca-2027-01', { version: 'velha', now: FIXED_NOW }),
    (error) => error.status === 409,
  );
});

test('admin campanhas: erro antigo em outra campanha não bloqueia edição', (t) => {
  // Campanha em andamento cujo evento saiu da coleta: já inválida no arquivo.
  const broken = campaign({ id: 'quebrada', eventIds: ['sumiu'] });
  const fixture = createFixture({ [FILE]: [broken] });
  t.after(() => fixture.cleanup());

  const state = getCampaignsState(fixture.root, { now: FIXED_NOW });
  assert.equal(state.errors.length, 1);
  assert.equal(state.campaigns[0].events[0].exists, false);

  const created = createCampaign(fixture.root, campaign(), {
    version: state.version,
    now: FIXED_NOW,
  });
  assert.equal(created.campaigns.length, 2);
});
