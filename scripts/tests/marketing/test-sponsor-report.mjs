import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';

import {
  createGa4Client,
  parseReportRows,
  resolveGa4Config,
  signServiceAccountJwt,
} from '../../lib/ga4-data.mjs';
import {
  buildGa4Queries,
  renderHtml,
  renderMarkdown,
  siteSections,
  summarizeSite,
} from '../../lib/sponsor-report.mjs';
import { reportPeriod } from '../../marketing/sponsor-report.mjs';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const credentials = {
  client_email: 'leitor@projeto.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
};

test('resolveGa4Config exige property numérica e credenciais', () => {
  assert.throws(() => resolveGa4Config({ GA4_PROPERTY_ID: 'G-9SX4L0YFHL' }), /GA4_PROPERTY_ID/);
  const config = resolveGa4Config({
    GA4_PROPERTY_ID: '123',
    GOOGLE_CREDENTIALS: JSON.stringify(credentials),
  });
  assert.equal(config.propertyId, '123');
});

test('JWT da conta de serviço é assinado em RS256 com escopo de leitura', () => {
  const jwt = signServiceAccountJwt(credentials, 1_700_000_000);
  const [header, claims, signature] = jwt.split('.');
  const payload = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.equal(payload.iss, credentials.client_email);
  assert.match(payload.scope, /analytics\.readonly/);
  assert.equal(payload.exp - payload.iat, 3600);
  assert.ok(
    crypto.verify('RSA-SHA256', Buffer.from(`${header}.${claims}`), publicKey, Buffer.from(signature, 'base64url')),
  );
});

test('parseReportRows converte dimensões e métricas', () => {
  const rows = parseReportRows({
    dimensionHeaders: [{ name: 'pagePath' }],
    metricHeaders: [{ name: 'screenPageViews' }],
    rows: [{ dimensionValues: [{ value: '/evento/a/' }], metricValues: [{ value: '42' }] }],
  });
  assert.deepEqual(rows, [{ pagePath: '/evento/a/', screenPageViews: 42 }]);
  assert.deepEqual(parseReportRows({}), []);
});

test('cliente autentica uma vez e chama runReport da propriedade', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(url);
    if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 't' }));
    assert.equal(init.headers.Authorization, 'Bearer t');
    return new Response(JSON.stringify({ metricHeaders: [{ name: 'sessions' }], rows: [{ metricValues: [{ value: '3' }] }] }));
  };
  const client = createGa4Client({ propertyId: '123', credentials }, { fetchImpl });
  assert.deepEqual(await client.runReport({}), [{ sessions: 3 }]);
  await client.runReport({});
  assert.equal(calls.filter((url) => url.includes('oauth2')).length, 1);
  assert.match(calls[1], /properties\/123:runReport$/);
});

test('cliente propaga erro da API', async () => {
  const fetchImpl = async (url) =>
    url.includes('oauth2')
      ? new Response(JSON.stringify({ access_token: 't' }))
      : new Response(JSON.stringify({ error: { message: 'dimensão não registrada' } }), { status: 400 });
  const client = createGa4Client({ propertyId: '1', credentials }, { fetchImpl });
  await assert.rejects(client.runReport({}), /dimensão não registrada/);
});

test('consultas filtram páginas dos eventos e a campanha prefixada', () => {
  const queries = buildGa4Queries({ campaignId: 'festa-x', slugs: ['a'], startDate: '2027-01-01', endDate: '2027-01-10' });
  assert.deepEqual(queries.pages.dimensionFilter.filter.inListFilter.values, ['/evento/a/', '/evento/a']);
  assert.equal(queries.traffic.dimensionFilter.filter.stringFilter.value, 'patrocinio-festa-x');
  assert.deepEqual(queries.events.dateRanges, [{ startDate: '2027-01-01', endDate: '2027-01-10' }]);
});

test('período padrão para no fim da campanha ou ontem', () => {
  const campaign = { start: '2027-01-05', end: '2027-01-20' };
  assert.deepEqual(reportPeriod(campaign, { today: '2027-01-10' }), { startDate: '2027-01-05', endDate: '2027-01-09' });
  assert.deepEqual(reportPeriod(campaign, { today: '2027-02-01' }), { startDate: '2027-01-05', endDate: '2027-01-20' });
  assert.deepEqual(reportPeriod(campaign, { start: '2027-01-07', end: '2027-01-08', today: '2027-02-01' }), {
    startDate: '2027-01-07',
    endDate: '2027-01-08',
  });
});

test('consolida views, impressões, cliques, saídas e taxas', () => {
  const site = summarizeSite(
    {
      pages: [
        { pagePath: '/evento/a/', screenPageViews: 90, totalUsers: 70 },
        { pagePath: '/evento/a', screenPageViews: 10, totalUsers: 5 },
      ],
      daily: [{ date: '20270105', screenPageViews: 100 }],
      traffic: [{ sessionSource: 'instagram', sessionMedium: 'story', sessionManualAdContent: 'story', sessions: 30, totalUsers: 28 }],
      events: [
        { eventName: 'view_promotion', 'customEvent:event_slug': 'a', 'customEvent:link_type': '(not set)', eventCount: 200 },
        { eventName: 'select_promotion', 'customEvent:event_slug': 'a', 'customEvent:link_type': '(not set)', eventCount: 20 },
        { eventName: 'outbound_click', 'customEvent:event_slug': 'a', 'customEvent:link_type': 'ticket', eventCount: 15 },
      ],
    },
    [{ slug: 'a', title: 'Festa A' }],
  );
  assert.equal(site.totals.views, 100);
  assert.equal(site.totals.campaignSessions, 30);
  assert.equal(site.totals.ctr, 0.1);
  assert.equal(site.totals.ticketRate, 0.15);
  assert.equal(site.perEvent[0].title, 'Festa A');
  assert.deepEqual(site.daily, [{ date: '2027-01-05', views: 100 }]);
  assert.equal(site.behaviorAvailable, true);
});

test('sem dimensões personalizadas o relatório avisa e não quebra', () => {
  const site = summarizeSite({ pages: [], daily: [], traffic: [], events: null }, [{ slug: 'a', title: 'A' }]);
  const report = { title: 'X <b>', subtitle: 'sub', sections: siteSections(site) };
  const markdown = renderMarkdown(report);
  assert.match(markdown, /event_slug e link_type/);
  assert.match(markdown, /Nenhuma sessão com a UTM/);
  const html = renderHtml(report);
  assert.match(html, /<title>X &lt;b&gt;<\/title>/);
  assert.match(html, /noindex/);
});

test('seção Instagram soma o último snapshot e cruza com sessões UTM', async () => {
  const { instagramSections } = await import('../../lib/sponsor-report.mjs');
  const insights = {
    1: {
      campaignId: 'c',
      productType: 'STORY',
      permalink: 'https://instagram.com/s/1',
      publishedAt: '2027-01-05T10:00:00+0000',
      latest: { at: '2027-01-05T18:00:00.000Z', metrics: { reach: 400, views: 500, link_clicks: 12 } },
    },
    2: {
      campaignId: 'c',
      productType: 'FEED',
      publishedAt: '2027-01-04T10:00:00+0000',
      latest: { at: '2027-01-06T00:00:00.000Z', metrics: { reach: 600, saved: 3 } },
    },
    3: { campaignId: 'outra', productType: 'FEED', latest: { at: 'x', metrics: { reach: 9 } } },
    4: { campaignId: 'c', productType: 'STORY', lastStatus: 'insufficient_viewers' },
  };
  const [summary, pieces] = instagramSections(insights, 'c', [
    { source: 'instagram', medium: 'story', sessions: 40 },
    { source: 'instagram', medium: 'post', sessions: 10 },
    { source: 'qr', medium: 'impresso', sessions: 5 },
  ]);
  const rows = Object.fromEntries(summary.table.rows);
  assert.equal(rows['Alcance somado das peças'], '1.000');
  assert.equal(rows['Sessões no site vindas do Instagram (UTM)'], '50');
  assert.equal(rows['Sessões no site por conta alcançada'], '5%');
  assert.equal(rows['Sessões via story (utm_medium=story)'], '40');
  assert.equal(pieces.table.rows.length, 3);
  assert.match(pieces.table.rows[0][0], /^Post/);
  assert.match(pieces.table.rows.at(-1).at(-1), /insufficient_viewers/);
});

test('campanha sem Instagram mostra aviso em vez de tabela', async () => {
  const { instagramSections } = await import('../../lib/sponsor-report.mjs');
  const markdown = renderMarkdown({ title: 't', subtitle: 's', sections: instagramSections({}, 'c') });
  assert.match(markdown, /Sem peças do Instagram/);
});
