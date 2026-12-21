import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildEvents, todayISO } from '../../lib/events.mjs';
import { sponsoredFirst } from '../../../src/utils/sponsoredFirst.ts';
import {
  isCampaignActive,
  readCampaigns,
  sponsoredFirst as sponsoredFirstStatic,
  validateCampaigns,
} from '../../lib/sponsorship.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const valid = {
  id: 'festival-x-2027-01',
  sponsor: 'Produtora X',
  eventIds: ['evt-1'],
  start: '2027-01-05',
  end: '2027-01-20',
  placements: ['destaque', 'story'],
  instagramMediaIds: ['17910829719673947'],
};

test('cadastro real de patrocínios é válido', () => {
  const instagram = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'src/data/instagram-events.json'), 'utf8'),
  );
  const liveIds = new Set(instagram.flatMap((event) => [event.id, ...(event.mergedIds ?? [])]));
  assert.deepEqual(validateCampaigns(readCampaigns(ROOT), { liveIds, today: todayISO() }), []);
});

test('campanha bem formada passa', () => {
  assert.deepEqual(validateCampaigns([valid], { liveIds: new Set(['evt-1']), today: '2027-01-10' }), []);
});

test('aponta id inválido, datas invertidas, placement e evento inexistentes', () => {
  const errors = validateCampaigns(
    [{ ...valid, id: 'Festival X', start: '2027-02-01', placements: ['outdoor'], eventIds: ['nada'] }],
    { liveIds: new Set(['evt-1']), today: '2027-01-10' },
  );
  assert.equal(errors.length, 4, errors.join('\n'));
});

test('ids de campanha duplicados são erro', () => {
  assert.equal(validateCampaigns([valid, valid]).length, 1);
});

test('campanha encerrada não exige que o evento ainda exista', () => {
  assert.deepEqual(
    validateCampaigns([{ ...valid, eventIds: ['antigo'] }], {
      liveIds: new Set(),
      today: '2027-03-01',
    }),
    [],
  );
});

test('janela da campanha inclui início e fim', () => {
  assert.equal(isCampaignActive(valid, '2027-01-05'), true);
  assert.equal(isCampaignActive(valid, '2027-01-20'), true);
  assert.equal(isCampaignActive(valid, '2027-01-21'), false);
});

test('buildEvents marca o evento patrocinado e o coloca em destaque', () => {
  const sample = buildEvents(ROOT)[0];
  if (!sample) return;
  const tmp = fs.mkdtempSync(path.join(ROOT, 'scripts', 'tests', '.tmp-sponsor-'));
  try {
    fs.cpSync(path.join(ROOT, 'src/data'), path.join(tmp, 'src/data'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'src/data/sponsored-campaigns.json'),
      JSON.stringify([{ ...valid, eventIds: [sample.id] }]),
    );
    const event = buildEvents(tmp).find((candidate) => candidate.id === sample.id);
    assert.deepEqual(event.sponsorship, {
      campaignId: valid.id,
      sponsor: valid.sponsor,
      start: valid.start,
      end: valid.end,
    });
    assert.equal(event.destaque, 'sim');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('listagem: campanha vigente vai ao topo sem mudar a ordem dos demais', () => {
  const sponsorship = { campaignId: valid.id, sponsor: valid.sponsor, start: valid.start, end: valid.end };
  const events = [{ id: 'a' }, { id: 'b' }, { id: 'c', sponsorship }, { id: 'd' }, { id: 'e', sponsorship }];
  const ids = (today) => {
    const spa = sponsoredFirst(events, today);
    assert.deepEqual(spa, sponsoredFirstStatic(events, today), 'SPA e estático divergem');
    return spa.map((event) => event.id).join('');
  };

  assert.equal(ids('2027-01-05'), 'ceabd');
  assert.equal(ids('2027-01-20'), 'ceabd');
  assert.equal(ids('2027-01-04'), 'abcde');
  assert.equal(ids('2027-01-21'), 'abcde');
});
