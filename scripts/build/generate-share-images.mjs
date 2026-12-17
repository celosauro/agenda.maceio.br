/**
 * Gera os cards de compartilhamento (Open Graph) em dist/share/:
 *  - home quadrada (1200×1200) e uma imagem larga (1200×630) por evento;
 *  - aliases estáveis home.jpg e evento/<slug>.jpg;
 *  - cache em .cache/share-cards (fora do dist), indexado pelo hash do
 *    template; SHARE_CACHE=off desliga o cache.
 *
 * É importado por generate-static-pages.mjs (etapa do `npm run build`); rodar
 * `npm run share:generate` executa apenas esta geração sobre um dist existente.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { buildEvents, generateEventSlug } from '../lib/events.mjs';
import {
  flyerToDataUri,
  renderCardJpeg,
  renderEventCard,
  renderFallbackCard,
  renderHomeCard,
  shareHash,
} from '../lib/share-card.mjs';
import {
  HOME_SHARE_HEIGHT,
  HOME_SHARE_WIDTH,
  SHARE_HEIGHT,
  SHARE_TEMPLATE_VERSION,
  SHARE_WIDTH,
} from '../lib/share-theme.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Impressão digital do renderizador. Muda quando o desenho do card ou as
 * dependências de render (fontes, satori, resvg, sharp) mudam, invalidando o
 * cache sem depender de alguém bumpar `SHARE_TEMPLATE_VERSION`.
 *
 * Fica no caminho do cache, não no nome do arquivo: os cards publicados mantêm
 * exatamente as mesmas URLs.
 */
const RENDER_FINGERPRINT = (() => {
  try {
    return shareHash(
      [
        fs.readFileSync(new URL('../lib/share-theme.mjs', import.meta.url), 'utf8'),
        fs.readFileSync(new URL('../lib/share-card.mjs', import.meta.url), 'utf8'),
        fs.readFileSync(path.join(REPO_ROOT, 'package-lock.json'), 'utf8'),
      ].join('\n'),
    );
  } catch {
    return 'no-fingerprint';
  }
})();

/** Raiz do cache de cards (fora de `dist`, que o Vite recria a cada build). */
function shareCacheRoot(root) {
  return path.join(root, process.env.SHARE_CACHE_DIR || '.cache/share-cards');
}

/**
 * Diretório do cache para o renderizador atual. `SHARE_CACHE=off` desliga o
 * cache e reproduz o comportamento antigo (útil para bissectar).
 */
function shareCacheDir(root) {
  if (process.env.SHARE_CACHE === 'off') return null;
  return path.join(shareCacheRoot(root), RENDER_FINGERPRINT);
}

function readCachedCard(dir, hash) {
  if (!dir) return null;

  try {
    const buffer = fs.readFileSync(path.join(dir, `${hash}.jpg`));
    // 0xFF 0xD8 é o início de um JPEG: descarta arquivo truncado/corrompido.
    return buffer.length > 1024 && buffer[0] === 0xff && buffer[1] === 0xd8 ? buffer : null;
  } catch {
    return null;
  }
}

function writeCachedCard(dir, hash, buffer) {
  if (!dir) return;

  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `${hash}.jpg`);
  const tmp = `${target}.${process.pid}.tmp`;

  // Grava em temporário e renomeia: um build cancelado não deixa card pela metade.
  fs.writeFileSync(tmp, buffer);
  fs.renameSync(tmp, target);
}

function normalizeSiteUrl(siteUrl) {
  return String(siteUrl || 'https://agenda.maceio.br').replace(/\/+$/, '');
}

function ensureOutputDir(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
}

export async function generateHomeShareImage({ root, siteUrl }) {
  const baseUrl = normalizeSiteUrl(siteUrl);
  const hash = shareHash([baseUrl, SHARE_TEMPLATE_VERSION].join('|'));
  const relativeUrl = `/share/home-${hash}.jpg`;
  const filePath = path.join(root, 'dist', relativeUrl.replace(/^\//, ''));
  const cacheDir = shareCacheDir(root);

  let buffer = readCachedCard(cacheDir, hash);
  const cached = Boolean(buffer);
  let quality = null;

  if (!buffer) {
    const result = await renderCardJpeg(renderHomeCard(), {
      width: HOME_SHARE_WIDTH,
      height: HOME_SHARE_HEIGHT,
    });
    buffer = result.buffer;
    quality = result.quality;
    writeCachedCard(cacheDir, hash, buffer);
  }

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
    cached,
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

  const hashFlyer = shareHash([baseHash, 'flyer'].join('|'));
  const hashFallback = shareHash([baseHash, 'fallback'].join('|'));
  const cacheDir = shareCacheDir(root);

  const finalize = (buffer, { hash, fallback, quality = null, cached }) => {
    const relativeUrl = `/share/evento/${slug}-${hash}.jpg`;
    const filePath = path.join(root, 'dist', relativeUrl.replace(/^\//, ''));

    ensureOutputDir(filePath);
    fs.writeFileSync(filePath, buffer);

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
      bytes: buffer.length,
      quality,
      fallback,
      slug,
      cached,
    };
  };

  // Caminho quente: o card com flyer já foi gerado em um build anterior.
  let buffer = readCachedCard(cacheDir, hashFlyer);
  if (buffer) return finalize(buffer, { hash: hashFlyer, fallback: false, cached: true });

  let flyerDataUri = null;
  try {
    flyerDataUri = await flyerToDataUri(event.thumbnail, root);
  } catch (error) {
    console.warn(`  ⚠️ Flyer indisponível para "${event.title}": ${error.message}`);
  }

  let fallback = !flyerDataUri;
  let hash = fallback ? hashFallback : hashFlyer;

  // Eventos sem flyer também são cacheáveis: sem isto eles renderizariam sempre.
  if (fallback) {
    buffer = readCachedCard(cacheDir, hashFallback);
    if (buffer) return finalize(buffer, { hash, fallback: true, cached: true });
  }

  let result;

  try {
    result = await renderCardJpeg(
      fallback ? renderFallbackCard(event) : renderEventCard(event, flyerDataUri),
    );
  } catch (error) {
    if (fallback) throw error;

    console.warn(`  ⚠️ Falha ao renderizar card com flyer de "${event.title}": ${error.message}`);
    fallback = true;
    hash = hashFallback;
    buffer = readCachedCard(cacheDir, hash);
    if (!buffer) result = await renderCardJpeg(renderFallbackCard(event));
  }

  if (buffer) return finalize(buffer, { hash, fallback: true, cached: true });

  buffer = result.buffer;
  writeCachedCard(cacheDir, hash, buffer);
  return finalize(buffer, { hash, fallback, quality: result.quality, cached: false });
}

export async function generateAllShareImages({ root = process.cwd(), siteUrl, events } = {}) {
  const baseUrl = normalizeSiteUrl(siteUrl);
  const allEvents = events || buildEvents(root);
  const home = await generateHomeShareImage({ root, siteUrl: baseUrl });
  const cards = [];

  for (const event of allEvents) {
    cards.push(await generateEventShareImage(event, { root, siteUrl: baseUrl }));
  }

  return { home, events: cards };
}

/**
 * Mantém no cache apenas os cards deste build: remove gerações antigas
 * (fingerprints diferentes) e cards de eventos que saíram da retenção.
 */
export function pruneShareCache({ root, validHashes }) {
  const dir = shareCacheDir(root);
  if (!dir) return 0;

  const base = shareCacheRoot(root);
  let removed = 0;

  if (fs.existsSync(base)) {
    for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
      const entryPath = path.join(base, entry.name);
      if (entryPath === dir) continue;

      fs.rmSync(entryPath, { recursive: true, force: true });
      removed += 1;
    }
  }

  if (!fs.existsSync(dir)) return removed;

  for (const file of fs.readdirSync(dir)) {
    const hash = file.endsWith('.jpg') ? file.slice(0, -4) : null;
    if (hash && validHashes.has(hash)) continue;

    fs.rmSync(path.join(dir, file), { force: true });
    removed += 1;
  }

  return removed;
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
