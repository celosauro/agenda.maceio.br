/**
 * Snapshots de insights do Instagram das peças patrocinadas.
 *
 * Stories só têm insights por 24 h: o workflow sponsor-insights.yml grava um
 * snapshot a cada 6 h em src/data/sponsor-insights.json e o relatório usa o
 * último snapshot de cada mídia.
 */

import fs from 'node:fs';
import path from 'node:path';

import { isCampaignActive } from './sponsorship.mjs';

export const INSIGHTS_PATH = 'src/data/sponsor-insights.json';

/** Métricas por tipo de mídia (Instagram API com Instagram Login). */
export const METRICS_BY_PRODUCT = {
  FEED: ['reach', 'views', 'likes', 'comments', 'saved', 'shares', 'total_interactions', 'profile_visits'],
  STORY: ['reach', 'views', 'shares', 'total_interactions', 'replies', 'navigation', 'link_clicks', 'profile_visits'],
  REELS: ['reach', 'views', 'likes', 'comments', 'saved', 'shares', 'total_interactions'],
};

/** Erro (#10) da Meta: story com menos de 5 visualizações não tem insights. */
export function isNotEnoughViewers(error) {
  return error?.code === 10;
}

/** `data[]` do endpoint de insights → { métrica: número }. */
export function parseInsights(response) {
  const metrics = {};
  for (const item of response?.data ?? []) {
    const value = item.total_value?.value ?? item.values?.[0]?.value;
    if (typeof value === 'number') metrics[item.name] = value;
  }
  return metrics;
}

export function readInsights(root = process.cwd()) {
  const file = path.join(root, INSIGHTS_PATH);
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function writeInsights(root, state) {
  const sorted = Object.fromEntries(Object.entries(state).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(path.join(root, INSIGHTS_PATH), `${JSON.stringify(sorted, null, 2)}\n`);
}

/**
 * Mídias a acompanhar: `instagramMediaIds` do cadastro + posts do pipeline
 * gravados com `campaignId` em instagram-posts.json. Com `today`, só
 * campanhas ativas (o workflow); sem ele, todas (relatório).
 */
export function trackedMedia(campaigns, posts = {}, { today } = {}) {
  const selected = today ? campaigns.filter((campaign) => isCampaignActive(campaign, today)) : campaigns;
  const ids = new Set(selected.map((campaign) => campaign.id));
  const media = new Map();
  for (const campaign of selected) {
    for (const mediaId of campaign.instagramMediaIds ?? []) {
      media.set(String(mediaId), campaign.id);
    }
  }
  for (const post of Object.values(posts)) {
    if (post?.campaignId && ids.has(post.campaignId) && post.mediaId) {
      media.set(String(post.mediaId), post.campaignId);
    }
  }
  return [...media].map(([mediaId, campaignId]) => ({ mediaId, campaignId }));
}

/**
 * Registra um snapshot. Mantém `latest` e um histórico com um registro por
 * dia (o último do dia vence), para não crescer a cada execução.
 * Snapshot sem métricas (story expirado, poucos viewers) não apaga o anterior.
 */
export function recordSnapshot(state, { mediaId, campaignId, info = {}, metrics, status = 'ok', at }) {
  const previous = state[mediaId] ?? { history: [] };
  const entry = {
    ...previous,
    campaignId,
    productType: info.media_product_type ?? previous.productType ?? null,
    permalink: info.permalink ?? previous.permalink ?? '',
    publishedAt: info.timestamp ?? previous.publishedAt ?? null,
    lastStatus: status,
    lastCheckedAt: at,
  };
  if (metrics && Object.keys(metrics).length) {
    const day = at.slice(0, 10);
    entry.latest = { at, metrics };
    entry.history = [...(previous.history ?? []).filter((item) => item.at.slice(0, 10) !== day), { at, metrics }];
  }
  return { ...state, [mediaId]: entry };
}
