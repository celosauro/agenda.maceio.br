import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  buildEvents,
  generateEventSlug,
  parseLocalDate,
} from './lib/events.mjs';
import {
  flyerToDataUri,
  renderCardJpeg,
  renderEventCard,
  renderFallbackCard,
  renderHomeCard,
  shareHash,
} from './lib/share-card.mjs';
import {
  HOME_SHARE_HEIGHT,
  HOME_SHARE_WIDTH,
  SHARE_HEIGHT,
  SHARE_TEMPLATE_VERSION,
  SHARE_WIDTH,
} from './lib/share-theme.mjs';

function normalizeSiteUrl(siteUrl) {
  return String(siteUrl || 'https://agenda.maceio.br').replace(/\/+$/, '');
}

function ensureOutputDir(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
}

export function countUpcomingThisWeek(events, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start);
  end.setDate(end.getDate() + 7);

  return events.filter((event) => {
    const date = parseLocalDate(event.date);
    return date >= start && date < end;
  }).length;
}

export async function generateHomeShareImage({ root, siteUrl, events, now = new Date() }) {
  const baseUrl = normalizeSiteUrl(siteUrl);
  const eventCount = countUpcomingThisWeek(events, now);
  const hash = shareHash(
    [
      baseUrl,
      eventCount,
      events.slice(0, 8).map((event) => event.id).join(','),
      SHARE_TEMPLATE_VERSION,
    ].join('|'),
  );
  const relativeUrl = `/share/home-${hash}.jpg`;
  const filePath = path.join(root, 'dist', relativeUrl.replace(/^\//, ''));
  const element = renderHomeCard({ eventCount });
  const { buffer, quality } = await renderCardJpeg(element, {
    width: HOME_SHARE_WIDTH,
    height: HOME_SHARE_HEIGHT,
  });

  ensureOutputDir(filePath);
  fs.writeFileSync(filePath, buffer);

  // Alias estável para o compartilhamento direto de arquivo no mobile.
  // O cliente adiciona ?v=<build> para furar o cache do CDN.
  const aliasRelativeUrl = '/share/home.jpg';
  const aliasPath = path.join(root, 'dist', aliasRelativeUrl.replace(/^\//, ''));
  ensureOutputDir(aliasPath);
  fs.copyFileSync(filePath, aliasPath);

  return {
    url: relativeUrl,
    absoluteUrl: `${baseUrl}${relativeUrl}`,
    filePath,
    aliasUrl: aliasRelativeUrl,
    aliasAbsoluteUrl: `${baseUrl}${aliasRelativeUrl}`,
    aliasPath,
    hash,
    width: HOME_SHARE_WIDTH,
    height: HOME_SHARE_HEIGHT,
    bytes: buffer.length,
    quality,
    eventCount,
  };
}

export async function generateEventShareImage(event, { root, siteUrl }) {
  const baseUrl = normalizeSiteUrl(siteUrl);
  const slug = generateEventSlug(event.date, event.title);
  const baseHash = shareHash(
    [
      event.id,
      event.title,
      event.date,
      event.time,
      event.location,
      event.address,
      event.category,
      event.thumbnail,
      baseUrl,
      SHARE_TEMPLATE_VERSION,
    ].join('|'),
  );

  let flyerDataUri = null;
  try {
    flyerDataUri = await flyerToDataUri(event.thumbnail, root);
  } catch (error) {
    console.warn(`  ⚠️ Flyer indisponível para "${event.title}": ${error.message}`);
  }

  let fallback = !flyerDataUri;
  let element = fallback ? renderFallbackCard(event) : renderEventCard(event, flyerDataUri);
  let result;

  try {
    result = await renderCardJpeg(element);
  } catch (error) {
    if (!fallback) {
      console.warn(`  ⚠️ Falha ao renderizar card com flyer de "${event.title}": ${error.message}`);
      fallback = true;
      element = renderFallbackCard(event);
      result = await renderCardJpeg(element);
    } else {
      throw error;
    }
  }

  const hash = shareHash([baseHash, fallback ? 'fallback' : 'flyer'].join('|'));
  const relativeUrl = `/share/evento/${slug}-${hash}.jpg`;
  const filePath = path.join(root, 'dist', relativeUrl.replace(/^\//, ''));

  ensureOutputDir(filePath);
  fs.writeFileSync(filePath, result.buffer);

  // Alias estável usado pelo Web Share API (envio do arquivo no mobile).
  const aliasRelativeUrl = `/share/evento/${slug}.jpg`;
  const aliasPath = path.join(root, 'dist', aliasRelativeUrl.replace(/^\//, ''));
  ensureOutputDir(aliasPath);
  fs.copyFileSync(filePath, aliasPath);

  return {
    url: relativeUrl,
    absoluteUrl: `${baseUrl}${relativeUrl}`,
    filePath,
    aliasUrl: aliasRelativeUrl,
    aliasAbsoluteUrl: `${baseUrl}${aliasRelativeUrl}`,
    aliasPath,
    hash,
    width: SHARE_WIDTH,
    height: SHARE_HEIGHT,
    bytes: result.buffer.length,
    quality: result.quality,
    fallback,
    slug,
  };
}

export async function generateAllShareImages({ root = process.cwd(), siteUrl, events } = {}) {
  const baseUrl = normalizeSiteUrl(siteUrl);
  const allEvents = events || buildEvents(root);
  const home = await generateHomeShareImage({ root, siteUrl: baseUrl, events: allEvents });
  const cards = [];

  for (const event of allEvents) {
    cards.push(await generateEventShareImage(event, { root, siteUrl: baseUrl }));
  }

  return { home, events: cards };
}

async function main() {
  const root = process.cwd();
  const siteUrl = normalizeSiteUrl(process.env.SITE_URL);
  const { home, events } = await generateAllShareImages({ root, siteUrl });
  const fallbacks = events.filter((card) => card.fallback).length;

  console.log(`  ✓ home: ${home.url} (${Math.round(home.bytes / 1024)} KB)`);
  console.log(`  ✓ ${events.length} cards de evento gerados`);
  if (fallbacks > 0) console.log(`  ⚠️ ${fallbacks} eventos usaram o fallback sem flyer`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
