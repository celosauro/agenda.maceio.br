/**
 * Valida as metatags de compartilhamento e os arquivos gerados no dist.
 * Roda depois do build; qualquer card faltando, fora das dimensões esperadas
 * (home quadrada, eventos largos) ou acima do orçamento derruba o processo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

import {
  HOME_SHARE_HEIGHT,
  HOME_SHARE_WIDTH,
  SHARE_HEIGHT,
  SHARE_MAX_BYTES,
  SHARE_WIDTH,
} from '../lib/share-theme.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
const SITE_URL = (process.env.SITE_URL || 'https://agenda.maceio.br').replace(/\/+$/, '');

function decodeEntities(value) {
  return String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function metaContent(html, attribute, name) {
  const pattern = new RegExp(
    `<meta\\s+${attribute}="${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s+content="([^"]*)"[^>]*>`,
    'i',
  );
  const match = html.match(pattern);
  return match ? decodeEntities(match[1]) : null;
}

function localPathForUrl(url) {
  const pathname = url.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
  return path.join(DIST, pathname.replace(/^\//, ''));
}

function collectPages() {
  const pages = [{ label: 'home', file: path.join(DIST, 'index.html') }];
  const eventDir = path.join(DIST, 'evento');

  if (fs.existsSync(eventDir)) {
    for (const entry of fs.readdirSync(eventDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const file = path.join(eventDir, entry.name, 'index.html');
      // Redirects de eventos antigos não têm card próprio.
      if (fs.existsSync(file) && /http-equiv="refresh"/i.test(fs.readFileSync(file, 'utf8'))) {
        continue;
      }
      pages.push({ label: `evento/${entry.name}`, file });
    }
  }

  return pages;
}

async function validateImage(file, label, errors, expectedWidth, expectedHeight) {
  if (!fs.existsSync(file)) {
    errors.push(`${label}: arquivo de imagem não existe (${file})`);
    return;
  }

  const stats = fs.statSync(file);
  if (stats.size > SHARE_MAX_BYTES) {
    errors.push(
      `${label}: imagem com ${Math.round(stats.size / 1024)} KB (limite ${Math.round(SHARE_MAX_BYTES / 1024)} KB)`,
    );
  }

  try {
    const metadata = await sharp(file).metadata();
    if (metadata.width !== expectedWidth || metadata.height !== expectedHeight) {
      errors.push(
        `${label}: imagem ${metadata.width}×${metadata.height} (esperado ${expectedWidth}×${expectedHeight})`,
      );
    }
    if (metadata.format !== 'jpeg') {
      errors.push(`${label}: formato ${metadata.format} (esperado jpeg)`);
    }
  } catch (error) {
    errors.push(`${label}: não foi possível ler a imagem (${error.message})`);
  }
}

async function validatePage(page, errors) {
  if (!fs.existsSync(page.file)) {
    errors.push(`${page.label}: HTML não encontrado (${page.file})`);
    return;
  }

  const html = fs.readFileSync(page.file, 'utf8');
  const image = metaContent(html, 'property', 'og:image');
  const width = metaContent(html, 'property', 'og:image:width');
  const height = metaContent(html, 'property', 'og:image:height');
  const type = metaContent(html, 'property', 'og:image:type');
  const alt = metaContent(html, 'property', 'og:image:alt');
  const twitterImage = metaContent(html, 'name', 'twitter:image');
  const twitterAlt = metaContent(html, 'name', 'twitter:image:alt');
  const isHome = page.label === 'home';
  const expectedWidth = isHome ? HOME_SHARE_WIDTH : SHARE_WIDTH;
  const expectedHeight = isHome ? HOME_SHARE_HEIGHT : SHARE_HEIGHT;

  if (!image) errors.push(`${page.label}: og:image ausente`);
  if (width !== String(expectedWidth)) {
    errors.push(`${page.label}: og:image:width=${width} (esperado ${expectedWidth})`);
  }
  if (height !== String(expectedHeight)) {
    errors.push(`${page.label}: og:image:height=${height} (esperado ${expectedHeight})`);
  }
  if (type !== 'image/jpeg') errors.push(`${page.label}: og:image:type=${type}`);
  if (!alt || alt.length < 10) errors.push(`${page.label}: og:image:alt vazio/curto`);
  if (!twitterImage) errors.push(`${page.label}: twitter:image ausente`);
  if (twitterImage !== image) errors.push(`${page.label}: twitter:image diferente de og:image`);
  if (!twitterAlt || twitterAlt.length < 10) {
    errors.push(`${page.label}: twitter:image:alt vazio/curto`);
  }

  if (image) {
    if (!image.startsWith(SITE_URL)) {
      errors.push(`${page.label}: og:image fora do SITE_URL (${image})`);
    } else {
      await validateImage(
        localPathForUrl(image),
        page.label,
        errors,
        expectedWidth,
        expectedHeight,
      );
    }
  }

  // O cliente usa o alias estável para compartilhar o arquivo no mobile.
  const aliasUrl = isHome
    ? '/share/home.jpg'
    : `/share/evento/${page.label.replace(/^evento\//, '')}.jpg`;
  await validateImage(
    path.join(DIST, aliasUrl.replace(/^\//, '')),
    `${page.label} (alias)`,
    errors,
    expectedWidth,
    expectedHeight,
  );
}

async function main() {
  if (!fs.existsSync(DIST)) {
    console.error('dist não encontrado. Rode `npm run build` antes.');
    process.exit(1);
  }

  const pages = collectPages();
  const errors = [];

  for (const page of pages) {
    await validatePage(page, errors);
  }

  if (errors.length > 0) {
    console.error(`\n✗ ${errors.length} problema(s) nas mídias de compartilhamento:`);
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }

  console.log(
    `  ✓ ${pages.length} páginas com OG + alias válidos (home ${HOME_SHARE_WIDTH}×${HOME_SHARE_HEIGHT}, eventos ${SHARE_WIDTH}×${SHARE_HEIGHT}, JPEG, < ${Math.round(SHARE_MAX_BYTES / 1024)} KB)`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
