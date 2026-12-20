/**
 * Relatório de campanha patrocinada: consultas GA4, consolidação e render
 * (Markdown + HTML). Funções puras; a CLI fica em
 * scripts/marketing/sponsor-report.mjs.
 */

import { escapeHtml } from './events.mjs';
import { sponsorCampaignName } from './utm.mjs';

export const PROMOTION_EVENTS = ['view_promotion', 'select_promotion', 'outbound_click'];

const LINK_LABELS = {
  ticket: 'Ingresso',
  source: 'Perfil do produtor',
  maps: 'Como chegar',
  calendar: 'Calendário',
};

function inList(fieldName, values) {
  return { filter: { fieldName, inListFilter: { values } } };
}

/** Caminhos de página dos eventos, com e sem barra final. */
export function eventPagePaths(slugs) {
  return slugs.flatMap((slug) => [`/evento/${slug}/`, `/evento/${slug}`]);
}

/**
 * Corpos de runReport da campanha. `events` usa dimensões personalizadas
 * (`event_slug`, `link_type`), que precisam estar registradas na propriedade.
 */
export function buildGa4Queries({ campaignId, slugs, startDate, endDate }) {
  const dateRanges = [{ startDate, endDate }];
  const pages = inList('pagePath', eventPagePaths(slugs));
  return {
    pages: {
      dateRanges,
      dimensions: [{ name: 'pagePath' }],
      metrics: [{ name: 'screenPageViews' }, { name: 'totalUsers' }],
      dimensionFilter: pages,
    },
    daily: {
      dateRanges,
      dimensions: [{ name: 'date' }],
      metrics: [{ name: 'screenPageViews' }],
      dimensionFilter: pages,
      orderBys: [{ dimension: { dimensionName: 'date' } }],
    },
    traffic: {
      dateRanges,
      dimensions: [
        { name: 'sessionSource' },
        { name: 'sessionMedium' },
        { name: 'sessionManualAdContent' },
      ],
      metrics: [{ name: 'sessions' }, { name: 'totalUsers' }],
      dimensionFilter: {
        filter: {
          fieldName: 'sessionCampaignName',
          stringFilter: { matchType: 'EXACT', value: sponsorCampaignName(campaignId) },
        },
      },
    },
    events: {
      dateRanges,
      dimensions: [
        { name: 'eventName' },
        { name: 'customEvent:event_slug' },
        { name: 'customEvent:link_type' },
      ],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: {
        andGroup: {
          expressions: [inList('eventName', PROMOTION_EVENTS), inList('customEvent:event_slug', slugs)],
        },
      },
    },
  };
}

function slugFromPath(pagePath) {
  return pagePath.replace(/^\/evento\//, '').replace(/\/$/, '');
}

function ratio(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : null;
}

/**
 * Consolida as linhas das consultas. `events` pode ser `null` quando as
 * dimensões personalizadas ainda não foram registradas.
 */
export function summarizeSite(
  { pages = [], daily = [], traffic = [], events = null },
  campaignEvents = [],
) {
  const titles = new Map(campaignEvents.map((event) => [event.slug, event.title]));
  const bySlug = new Map();
  const ensure = (slug) => {
    if (!bySlug.has(slug)) {
      bySlug.set(slug, {
        slug,
        title: titles.get(slug) ?? slug,
        views: 0,
        users: 0,
        impressions: 0,
        clicks: 0,
        outbound: {},
      });
    }
    return bySlug.get(slug);
  };
  campaignEvents.forEach((event) => ensure(event.slug));

  for (const row of pages) {
    const item = ensure(slugFromPath(row.pagePath));
    item.views += row.screenPageViews;
    // Usuários somados entre /x e /x/ podem contar a mesma pessoa duas vezes;
    // a diferença é desprezível e a barra final é o caminho canônico.
    item.users += row.totalUsers;
  }

  if (events) {
    for (const row of events) {
      const item = ensure(row['customEvent:event_slug']);
      if (row.eventName === 'view_promotion') item.impressions += row.eventCount;
      else if (row.eventName === 'select_promotion') item.clicks += row.eventCount;
      else if (row.eventName === 'outbound_click') {
        const type = row['customEvent:link_type'] || '(not set)';
        item.outbound[type] = (item.outbound[type] ?? 0) + row.eventCount;
      }
    }
  }

  const perEvent = [...bySlug.values()].map((item) => ({
    ...item,
    ctr: ratio(item.clicks, item.impressions),
    ticketRate: ratio(item.outbound.ticket ?? 0, item.views),
  }));
  const sum = (key) => perEvent.reduce((total, item) => total + item[key], 0);
  const outboundTotals = {};
  for (const item of perEvent) {
    for (const [type, count] of Object.entries(item.outbound)) {
      outboundTotals[type] = (outboundTotals[type] ?? 0) + count;
    }
  }

  const totals = {
    views: sum('views'),
    users: sum('users'),
    impressions: sum('impressions'),
    clicks: sum('clicks'),
    outbound: outboundTotals,
    campaignSessions: traffic.reduce((total, row) => total + row.sessions, 0),
  };
  totals.ctr = ratio(totals.clicks, totals.impressions);
  totals.ticketRate = ratio(outboundTotals.ticket ?? 0, totals.views);

  return {
    totals,
    perEvent,
    daily: daily.map((row) => ({
      date: `${row.date.slice(0, 4)}-${row.date.slice(4, 6)}-${row.date.slice(6, 8)}`,
      views: row.screenPageViews,
    })),
    traffic: traffic
      .map((row) => ({
        source: row.sessionSource,
        medium: row.sessionMedium,
        content: row.sessionManualAdContent,
        sessions: row.sessions,
        users: row.totalUsers,
      }))
      .sort((a, b) => b.sessions - a.sessions),
    behaviorAvailable: Boolean(events),
  };
}

const number = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
export const fmt = (value) => (value === null || value === undefined ? '—' : number.format(value));
export const pct = (value) => (value === null || value === undefined ? '—' : percent.format(value));

/**
 * Bloco de relatório: título, parágrafos e tabelas. Render único para
 * Markdown e HTML; a Parte Instagram acrescenta blocos do mesmo formato.
 */
export function siteSections(site) {
  const { totals } = site;
  const sections = [
    {
      title: 'Resumo no site',
      table: {
        head: ['Indicador', 'Valor'],
        rows: [
          ['Visualizações da página do evento', fmt(totals.views)],
          ['Usuários na página do evento', fmt(totals.users)],
          ['Sessões vindas dos links da campanha (UTM)', fmt(totals.campaignSessions)],
          ['Impressões do destaque patrocinado', fmt(totals.impressions)],
          ['Cliques no destaque patrocinado', fmt(totals.clicks)],
          ['CTR do destaque', pct(totals.ctr)],
          ['Cliques em "Ver ingressos"', fmt(totals.outbound.ticket ?? 0)],
          ['Taxa de clique em ingresso por visualização', pct(totals.ticketRate)],
        ],
      },
    },
    {
      title: 'Por evento',
      table: {
        head: ['Evento', 'Views', 'Impressões', 'Cliques', 'CTR', ...Object.values(LINK_LABELS)],
        rows: site.perEvent.map((item) => [
          item.title,
          fmt(item.views),
          fmt(item.impressions),
          fmt(item.clicks),
          pct(item.ctr),
          ...Object.keys(LINK_LABELS).map((type) => fmt(item.outbound[type] ?? 0)),
        ]),
      },
    },
    {
      title: 'Origem do tráfego da campanha (UTM)',
      empty: 'Nenhuma sessão com a UTM da campanha no período.',
      table: {
        head: ['Origem', 'Mídia', 'Peça', 'Sessões', 'Usuários'],
        rows: site.traffic.map((row) => [row.source, row.medium, row.content, fmt(row.sessions), fmt(row.users)]),
      },
    },
    {
      title: 'Visualizações por dia',
      empty: 'Sem visualizações no período.',
      table: {
        head: ['Dia', 'Views'],
        rows: site.daily.map((row) => [row.date, fmt(row.views)]),
      },
    },
  ];
  if (!site.behaviorAvailable) {
    sections[0].note =
      'Impressões, cliques e saídas indisponíveis: registre as dimensões personalizadas event_slug e link_type no GA4 (docs/ANALYTICS_SETUP.md).';
  }
  return sections;
}

function mdCell(value) {
  return String(value ?? '').replaceAll('|', '\\|');
}

export function renderMarkdown({ title, subtitle, sections }) {
  const out = [`# ${title}`, '', subtitle, ''];
  for (const section of sections) {
    out.push(`## ${section.title}`, '');
    if (section.note) out.push(`> ${section.note}`, '');
    if (!section.table.rows.length) {
      out.push(section.empty ?? 'Sem dados.', '');
      continue;
    }
    out.push(`| ${section.table.head.map(mdCell).join(' | ')} |`);
    out.push(`| ${section.table.head.map(() => '---').join(' | ')} |`);
    for (const row of section.table.rows) out.push(`| ${row.map(mdCell).join(' | ')} |`);
    out.push('');
  }
  return out.join('\n');
}

export function renderHtml({ title, subtitle, sections }) {
  const body = sections
    .map((section) => {
      const note = section.note ? `<p class="note">${escapeHtml(section.note)}</p>` : '';
      const table = section.table.rows.length
        ? `<table><thead><tr>${section.table.head.map((cell) => `<th>${escapeHtml(cell)}</th>`).join('')}</tr></thead><tbody>${section.table.rows
            .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
            .join('')}</tbody></table>`
        : `<p>${escapeHtml(section.empty ?? 'Sem dados.')}</p>`;
      return `<section><h2>${escapeHtml(section.title)}</h2>${note}${table}</section>`;
    })
    .join('\n');
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;color:#0f172a;max-width:960px;margin:0 auto;padding:24px 16px;line-height:1.5}
h1{font-size:1.6rem;margin:0 0 4px}h2{font-size:1.15rem;margin:32px 0 8px}
.sub{color:#475569;margin:0 0 16px}.note{background:#fffbeb;border:1px solid #fcd34d;border-radius:8px;padding:8px 12px;font-size:.9rem}
table{border-collapse:collapse;width:100%;font-size:.9rem;display:block;overflow-x:auto}
th,td{border-bottom:1px solid #e2e8f0;padding:6px 10px;text-align:left;white-space:nowrap}
td:not(:first-child),th:not(:first-child){text-align:right;font-variant-numeric:tabular-nums}
th{background:#f8fafc}
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
<p class="sub">${escapeHtml(subtitle)}</p>
${body}
</body>
</html>
`;
}

const PRODUCT_LABELS = { FEED: 'Post', STORY: 'Story', REELS: 'Reels' };
const PRODUCT_MEDIUM = { FEED: 'post', STORY: 'story', REELS: 'post' };

/**
 * Seções do Instagram a partir de src/data/sponsor-insights.json (último
 * snapshot de cada mídia da campanha) e das sessões UTM do GA4.
 */
export function instagramSections(insights, campaignId, traffic = []) {
  const entries = Object.entries(insights)
    .filter(([, entry]) => entry.campaignId === campaignId)
    .map(([mediaId, entry]) => ({ mediaId, ...entry }))
    .sort((a, b) => String(a.publishedAt).localeCompare(String(b.publishedAt)));

  const sessionsByMedium = {};
  for (const row of traffic) {
    if (row.source === 'instagram') {
      sessionsByMedium[row.medium] = (sessionsByMedium[row.medium] ?? 0) + row.sessions;
    }
  }

  const metric = (entry, name) => entry.latest?.metrics?.[name];
  const total = (name) =>
    entries.reduce((sum, entry) => sum + (metric(entry, name) ?? 0), 0);
  const reach = total('reach');
  const instagramSessions = Object.values(sessionsByMedium).reduce((a, b) => a + b, 0);

  const pieces = {
    title: 'Instagram — por peça',
    empty:
      'Nenhuma peça do Instagram com insights. Liste os ids em instagramMediaIds ou publique com --campaign, e rode o sponsor-insights.',
    table: {
      head: ['Peça', 'Publicada', 'Alcance', 'Views', 'Interações', 'Salvos', 'Compart.', 'Cliques no link', 'Atualizado'],
      rows: entries.map((entry) => [
        `${PRODUCT_LABELS[entry.productType] ?? 'Mídia'} ${entry.permalink || entry.mediaId}`,
        entry.publishedAt ? entry.publishedAt.slice(0, 10) : '—',
        fmt(metric(entry, 'reach')),
        fmt(metric(entry, 'views')),
        fmt(metric(entry, 'total_interactions')),
        fmt(metric(entry, 'saved')),
        fmt(metric(entry, 'shares')),
        fmt(metric(entry, 'link_clicks')),
        entry.latest ? entry.latest.at.slice(0, 16).replace('T', ' ') : `sem dados (${entry.lastStatus})`,
      ]),
    },
  };

  const summary = {
    title: 'Instagram — resumo',
    table: {
      head: ['Indicador', 'Valor'],
      rows: entries.length
        ? [
            ['Peças publicadas', fmt(entries.length)],
            ['Alcance somado das peças', fmt(reach)],
            ['Views somadas', fmt(total('views'))],
            ['Interações', fmt(total('total_interactions'))],
            ['Sessões no site vindas do Instagram (UTM)', fmt(instagramSessions)],
            ['Sessões no site por conta alcançada', pct(reach ? instagramSessions / reach : null)],
            ...Object.entries(PRODUCT_MEDIUM)
              .filter(([type]) => entries.some((entry) => entry.productType === type))
              .map(([type, medium]) => [
                `Sessões via ${PRODUCT_LABELS[type].toLowerCase()} (utm_medium=${medium})`,
                fmt(sessionsByMedium[medium] ?? 0),
              ]),
          ]
        : [],
    },
    empty: 'Sem peças do Instagram nesta campanha.',
  };
  if (entries.length) {
    summary.note =
      'Alcance somado conta a mesma conta uma vez por peça. Stories só têm insights por 24 h: os números são o último snapshot coletado.';
  }

  return [summary, pieces];
}
