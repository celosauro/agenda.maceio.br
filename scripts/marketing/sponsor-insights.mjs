#!/usr/bin/env node
/**
 * Coleta insights do Instagram das peças patrocinadas e grava um snapshot em
 * src/data/sponsor-insights.json.
 *
 *   node scripts/marketing/sponsor-insights.mjs [--campaign <id>] [--all] [--dry-run]
 *
 * Padrão: mídias de campanhas ativas hoje (America/Maceio). --campaign limita
 * a uma campanha (ativa ou não); --all inclui campanhas encerradas.
 * --dry-run lista as mídias sem chamar a API.
 *
 * Requer IG_ACCESS_TOKEN com o escopo instagram_business_manage_insights
 * (docs/INSTAGRAM_META_SETUP.md). Só leitura: não publica nada.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { loadLocalEnv } from '../lib/env.js';
import { todayISO } from '../lib/events.mjs';
import { DEFAULT_API_VERSION, getMediaInfo, getMediaInsights } from '../lib/instagram-api.mjs';
import {
  METRICS_BY_PRODUCT,
  isNotEnoughViewers,
  parseInsights,
  readInsights,
  recordSnapshot,
  trackedMedia,
  writeInsights,
} from '../lib/sponsor-insights.mjs';
import { readCampaigns, validateCampaigns } from '../lib/sponsorship.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Coleta uma mídia; nunca lança (erro vira status no snapshot). */
export async function collectMedia({ mediaId, token, version, api = { getMediaInfo, getMediaInsights } }) {
  let info = {};
  try {
    info = await api.getMediaInfo({ mediaId, token, version });
    const metrics = METRICS_BY_PRODUCT[info.media_product_type] ?? METRICS_BY_PRODUCT.FEED;
    const response = await api.getMediaInsights({ mediaId, token, version, metrics });
    return { info, metrics: parseInsights(response), status: 'ok' };
  } catch (error) {
    if (isNotEnoughViewers(error)) return { info, metrics: null, status: 'insufficient_viewers' };
    return { info, metrics: null, status: `error: ${error.message}` };
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      campaign: { type: 'string' },
      all: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
    },
  });

  const campaigns = readCampaigns(ROOT);
  const errors = validateCampaigns(campaigns);
  if (errors.length) {
    console.error(`Cadastro inválido:\n- ${errors.join('\n- ')}`);
    process.exit(1);
  }

  const posts = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/instagram-posts.json'), 'utf8'));
  const scope = values.campaign ? campaigns.filter((campaign) => campaign.id === values.campaign) : campaigns;
  if (values.campaign && scope.length === 0) {
    console.error(`Campanha "${values.campaign}" não existe.`);
    process.exit(1);
  }
  const today = values.campaign || values.all ? undefined : todayISO();
  const media = trackedMedia(scope, posts, { today });

  if (media.length === 0) {
    console.log('Nenhuma mídia patrocinada para coletar.');
    return;
  }
  if (values['dry-run']) {
    console.log(`[dry-run] ${media.length} mídia(s):`);
    for (const item of media) console.log(`  ${item.mediaId} (${item.campaignId})`);
    return;
  }

  // Mesmo padrão do ig:publish: .env.local (token) e depois .env.
  loadLocalEnv(path.join(ROOT, '.env.local'));
  loadLocalEnv();
  const token = process.env.IG_ACCESS_TOKEN;
  if (!token) {
    console.error('IG_ACCESS_TOKEN ausente.');
    process.exit(1);
  }
  const version = process.env.IG_API_VERSION || DEFAULT_API_VERSION;

  let state = readInsights(ROOT);
  const at = new Date().toISOString();
  let failures = 0;
  for (const { mediaId, campaignId } of media) {
    const result = await collectMedia({ mediaId, token, version });
    state = recordSnapshot(state, { mediaId, campaignId, ...result, at });
    if (result.status.startsWith('error')) failures += 1;
    console.log(`${result.status === 'ok' ? '✓' : '⚠'} ${mediaId} (${campaignId}): ${result.status}`);
  }
  writeInsights(ROOT, state);

  // Falha total costuma ser token sem o escopo de insights: sinaliza no CI.
  if (failures === media.length) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(`\n✖ ${error.message}\n`);
    process.exitCode = 1;
  });
}
