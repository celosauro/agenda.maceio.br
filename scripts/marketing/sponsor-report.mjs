#!/usr/bin/env node
/**
 * Relatório de uma campanha patrocinada.
 *
 *   npm run sponsor:report -- --campaign <id> [--start YYYY-MM-DD] [--end YYYY-MM-DD] [--dry-run]
 *
 * Consulta a GA4 Data API (views das páginas dos eventos, sessões com a UTM
 * da campanha, impressões/cliques do destaque e cliques de saída), junta o
 * último snapshot de insights do Instagram (src/data/sponsor-insights.json,
 * ver sponsor-insights.mjs) e grava out/sponsor/<id>/relatorio.md e .html.
 *
 * Período padrão: início da campanha até o fim dela ou ontem, o que vier
 * antes (o GA4 consolida o dia corrente com atraso).
 *
 * --dry-run imprime as consultas sem chamar a API.
 * Requer GA4_PROPERTY_ID e GOOGLE_CREDENTIALS (ver docs/ANALYTICS_SETUP.md).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { loadLocalEnv } from '../lib/env.js';
import { buildEvents, generateEventSlug, todayISO } from '../lib/events.mjs';
import { createGa4Client, resolveGa4Config } from '../lib/ga4-data.mjs';
import { findCampaign, readCampaigns, validateCampaigns } from '../lib/sponsorship.mjs';
import { readInsights } from '../lib/sponsor-insights.mjs';
import {
  buildGa4Queries,
  instagramSections,
  renderHtml,
  renderMarkdown,
  siteSections,
  summarizeSite,
} from '../lib/sponsor-report.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Período do relatório: campanha recortada até ontem (America/Maceio). */
export function reportPeriod(campaign, { start, end, today = todayISO() } = {}) {
  const yesterday = addDays(today, -1);
  const startDate = start || campaign.start;
  const endDate = end || (campaign.end < yesterday ? campaign.end : yesterday);
  return { startDate, endDate };
}

/**
 * Slugs dos eventos da campanha. Usa a agenda atual e, para eventos que já
 * saíram dela, a lista `slugs` opcional do cadastro.
 */
function campaignSlugs(campaign, events) {
  const fromAgenda = events
    .filter((event) => event.sponsorship?.campaignId === campaign.id)
    .map((event) => ({ slug: generateEventSlug(event.date, event.title), title: event.title }));
  const known = new Set(fromAgenda.map((event) => event.slug));
  const extra = (campaign.slugs ?? [])
    .filter((slug) => !known.has(slug))
    .map((slug) => ({ slug, title: slug }));
  return [...fromAgenda, ...extra];
}

async function main() {
  const { values } = parseArgs({
    options: {
      campaign: { type: 'string' },
      start: { type: 'string' },
      end: { type: 'string' },
      out: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
    },
  });
  if (!values.campaign) {
    console.error('Uso: npm run sponsor:report -- --campaign <id> [--start] [--end] [--dry-run]');
    process.exit(1);
  }

  const campaigns = readCampaigns(ROOT);
  const errors = validateCampaigns(campaigns);
  if (errors.length) {
    console.error(`Cadastro inválido:\n- ${errors.join('\n- ')}`);
    process.exit(1);
  }
  const campaign = findCampaign(campaigns, values.campaign);
  if (!campaign) {
    console.error(`Campanha "${values.campaign}" não existe em src/data/sponsored-campaigns.json`);
    process.exit(1);
  }

  const events = campaignSlugs(campaign, buildEvents(ROOT));
  if (events.length === 0) {
    console.error('Nenhum evento da campanha encontrado. Para eventos que já saíram da agenda, liste os slugs em "slugs".');
    process.exit(1);
  }

  const { startDate, endDate } = reportPeriod(campaign, values);
  if (startDate > endDate) {
    console.error(`Período vazio (${startDate} a ${endDate}): a campanha ainda não tem um dia completo.`);
    process.exit(1);
  }

  const queries = buildGa4Queries({
    campaignId: campaign.id,
    slugs: events.map((event) => event.slug),
    startDate,
    endDate,
  });

  if (values['dry-run']) {
    console.log(`[dry-run] ${campaign.id}: ${events.length} evento(s), ${startDate} a ${endDate}`);
    console.log(JSON.stringify(queries, null, 2));
    return;
  }

  // Mesmo padrão do ig:publish: .env.local (token) e depois .env.
  loadLocalEnv(path.join(ROOT, '.env.local'));
  loadLocalEnv();
  const client = createGa4Client(resolveGa4Config());

  const [pages, daily, traffic] = await Promise.all([
    client.runReport(queries.pages),
    client.runReport(queries.daily),
    client.runReport(queries.traffic),
  ]);
  let behavior = null;
  try {
    behavior = await client.runReport(queries.events);
  } catch (error) {
    console.warn(`Aviso: impressões/cliques indisponíveis (${error.message}).`);
  }

  const site = summarizeSite({ pages, daily, traffic, events: behavior }, events);
  const report = {
    title: `${campaign.sponsor} — relatório de patrocínio`,
    subtitle: `Campanha ${campaign.id} · ${startDate} a ${endDate} · Agenda Maceió`,
    sections: [
      ...siteSections(site),
      ...instagramSections(readInsights(ROOT), campaign.id, site.traffic),
    ],
  };

  const outDir = path.resolve(values.out || path.join(ROOT, 'out', 'sponsor', campaign.id));
  fs.mkdirSync(outDir, { recursive: true });
  const markdown = renderMarkdown(report);
  fs.writeFileSync(path.join(outDir, 'relatorio.md'), markdown);
  fs.writeFileSync(path.join(outDir, 'relatorio.html'), renderHtml(report));

  console.log(markdown);
  console.log(`Relatório em ${path.relative(ROOT, outDir)}/relatorio.{md,html}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(`\n✖ ${error.message}\n`);
    process.exitCode = 1;
  });
}
