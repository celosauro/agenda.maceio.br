#!/usr/bin/env node
/**
 * Links com UTM e QR codes de uma campanha patrocinada.
 *
 *   npm run sponsor:links -- --campaign <id>
 *
 * Lê src/data/sponsored-campaigns.json e, para cada evento × peça com link
 * (post, story, bio, whatsapp, qr), grava em out/sponsor/<id>/:
 *   - links.md   tabela pronta para colar na legenda/briefing
 *   - links.csv  mesma lista, para planilha
 *   - qr/<peça>-<slug>.svg
 * Não chama serviço externo.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import QRCode from 'qrcode';

import { buildEvents, generateEventSlug } from '../lib/events.mjs';
import { findCampaign, readCampaigns, validateCampaigns } from '../lib/sponsorship.mjs';
import { PLACEMENT_UTM, sponsorEventUrl } from '../lib/utm.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_SITE_URL = 'https://agenda.maceio.br';

/** Resolve os eventos da campanha (pelo id atual ou por um id absorvido). */
export function campaignEvents(campaign, events) {
  return events.filter((event) => event.sponsorship?.campaignId === campaign.id);
}

/** Linhas evento × peça com link. Sem `placements`, gera todas as peças com link. */
export function buildLinkRows(campaign, events, siteUrl) {
  const placements = (campaign.placements?.length ? campaign.placements : Object.keys(PLACEMENT_UTM))
    .filter((placement) => PLACEMENT_UTM[placement]);
  return events.flatMap((event) => {
    const slug = generateEventSlug(event.date, event.title);
    return placements.map((placement) => ({
      slug,
      title: event.title,
      placement,
      url: sponsorEventUrl({ siteUrl, slug, campaignId: campaign.id, placement }),
    }));
  });
}

function csvCell(value) {
  return /[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

async function main() {
  const { values } = parseArgs({
    options: { campaign: { type: 'string' }, out: { type: 'string' } },
  });
  if (!values.campaign) {
    console.error('Uso: npm run sponsor:links -- --campaign <id>');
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

  const siteUrl = process.env.SITE_URL || DEFAULT_SITE_URL;
  const events = campaignEvents(campaign, buildEvents(ROOT));
  if (events.length === 0) {
    console.error('Nenhum evento da campanha está na agenda (ocultos, passados ou ids errados).');
    process.exit(1);
  }

  const rows = buildLinkRows(campaign, events, siteUrl);
  const outDir = path.resolve(values.out || path.join(ROOT, 'out', 'sponsor', campaign.id));
  fs.mkdirSync(path.join(outDir, 'qr'), { recursive: true });

  for (const row of rows) {
    const svg = await QRCode.toString(row.url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
    fs.writeFileSync(path.join(outDir, 'qr', `${row.placement}-${row.slug}.svg`), svg);
  }

  const md = [
    `# ${campaign.sponsor} — ${campaign.id}`,
    '',
    `Período: ${campaign.start} a ${campaign.end}`,
    '',
    '| Evento | Peça | Link |',
    '| --- | --- | --- |',
    ...rows.map((row) => `| ${row.title} | ${row.placement} | ${row.url} |`),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(outDir, 'links.md'), md);
  fs.writeFileSync(
    path.join(outDir, 'links.csv'),
    ['evento,slug,peca,url', ...rows.map((row) => [row.title, row.slug, row.placement, row.url].map(csvCell).join(','))].join('\n') + '\n',
  );

  console.log(md);
  console.log(`${rows.length} link(s) e QR(s) em ${path.relative(ROOT, outDir)}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(`\n✖ ${error.message}\n`);
    process.exitCode = 1;
  });
}
