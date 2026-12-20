import assert from 'node:assert/strict';
import test from 'node:test';

import { QR_URLS } from '../../lib/divulgue-theme.mjs';
import { buildUtmUrl, sponsorCampaignName, sponsorEventUrl } from '../../lib/utm.mjs';
import { buildLinkRows } from '../../marketing/sponsor-links.mjs';

test('buildUtmUrl mantém a ordem source, medium, campaign, content', () => {
  assert.equal(
    buildUtmUrl('https://agenda.maceio.br/', {
      source: 'qr',
      medium: 'flyer',
      campaign: 'divulgacao',
      content: 'a5',
    }),
    'https://agenda.maceio.br/?utm_source=qr&utm_medium=flyer&utm_campaign=divulgacao&utm_content=a5',
  );
});

test('buildUtmUrl exige source, medium e campaign', () => {
  assert.throws(() => buildUtmUrl('https://agenda.maceio.br/', { source: 'qr' }));
});

test('kit de divulgação continua com os mesmos QR', () => {
  assert.equal(
    QR_URLS.social,
    'https://agenda.maceio.br/?utm_source=qr&utm_medium=social&utm_campaign=divulgacao',
  );
  assert.equal(
    QR_URLS.cartaz,
    'https://agenda.maceio.br/?utm_source=qr&utm_medium=cartaz&utm_campaign=divulgacao',
  );
});

test('link patrocinado aponta para a página do evento com campanha prefixada', () => {
  assert.equal(sponsorCampaignName('festa-x'), 'patrocinio-festa-x');
  assert.equal(
    sponsorEventUrl({
      siteUrl: 'https://agenda.maceio.br/',
      slug: '10-01-2027-festa-x',
      campaignId: 'festa-x',
      placement: 'story',
    }),
    'https://agenda.maceio.br/evento/10-01-2027-festa-x/?utm_source=instagram&utm_medium=story&utm_campaign=patrocinio-festa-x&utm_content=story',
  );
  assert.equal(
    sponsorEventUrl({ siteUrl: 'https://x', slug: 's', campaignId: 'c', placement: 'destaque' }),
    null,
  );
});

test('buildLinkRows gera uma linha por evento × peça com link', () => {
  const rows = buildLinkRows(
    { id: 'c', placements: ['destaque', 'post', 'qr'] },
    [{ date: '2027-01-10T20:00:00', title: 'Festa X' }],
    'https://agenda.maceio.br',
  );
  assert.deepEqual(
    rows.map((row) => [row.slug, row.placement]),
    [
      ['10-01-2027-festa-x', 'post'],
      ['10-01-2027-festa-x', 'qr'],
    ],
  );
});
