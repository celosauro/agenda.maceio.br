/**
 * Otimiza as imagens de eventos copiadas para o dist antes do deploy.
 *
 * Para cada flyer:
 *  - reencoda a base JPEG para no máximo 1200 px de largura e qualidade 78,
 *    mantendo o mesmo caminho (fallback do `src` e dos cards de compartilhamento);
 *  - gera variantes WebP em 320/640/960/1200 px, usadas pelo `srcset` da SPA e
 *    do HTML estático (ver scripts/lib/images.mjs e src/utils/responsiveImage.ts).
 *
 * As variantes nunca ampliam o original: uma foto de 720 px gera arquivos de
 * 720 px com os descritores 960w/1200w, e o navegador só escolhe esse candidato
 * quando o slot realmente pede essa densidade.
 *
 * Roda depois do `vite build` e antes de generate-static-pages.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

import { RESPONSIVE_IMAGE_WIDTHS } from '../lib/images.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const IMAGE_DIR = path.join(ROOT, 'dist/images/instagram');
const MAX_WIDTH = 1200;
const BASE_QUALITY = 78;
const WEBP_QUALITY = 72;
const WARN_BYTES = 500 * 1024;
const CONCURRENCY = 4;
const VARIANT_RE = /-(?:320|640|960|1200)\.webp$/i;

function formatKB(bytes) {
  return `${Math.round(bytes / 1024)} KB`;
}

function formatMB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Reencoda a base no próprio caminho; devolve o tamanho final. */
async function optimizeBase(file) {
  const filePath = path.join(IMAGE_DIR, file);
  const before = fs.statSync(filePath).size;
  const extension = path.extname(file).toLowerCase();

  if (!['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) {
    return { file, before, after: before, skipped: true, width: null };
  }

  const image = sharp(filePath, { failOn: 'error' }).rotate().resize({
    width: MAX_WIDTH,
    withoutEnlargement: true,
  });

  let buffer;
  if (extension === '.png') {
    buffer = await image.png({ quality: BASE_QUALITY, compressionLevel: 9 }).toBuffer();
  } else if (extension === '.webp') {
    buffer = await image.webp({ quality: BASE_QUALITY }).toBuffer();
  } else {
    buffer = await image.jpeg({ quality: BASE_QUALITY, mozjpeg: true }).toBuffer();
  }

  // Não piorar um arquivo já pequeno/otimizado.
  if (buffer.length < before) fs.writeFileSync(filePath, buffer);

  return {
    file,
    before,
    after: Math.min(before, buffer.length),
    skipped: buffer.length >= before,
    // A largura final considera a orientação EXIF aplicada pelo `rotate()`.
    width: (await sharp(buffer).metadata()).width ?? null,
  };
}

/** Gera as quatro variantes WebP ao lado da base. */
async function generateVariants(file, originalWidth) {
  const filePath = path.join(IMAGE_DIR, file);
  const baseName = file.replace(/\.[^.]+$/, '');
  let bytes = 0;

  for (const width of RESPONSIVE_IMAGE_WIDTHS) {
    // Mantém o descritor fixo mesmo quando o original é menor: o arquivo
    // resultante fica na largura nativa, sem ampliação.
    const targetWidth = Math.min(width, MAX_WIDTH, originalWidth || width);
    const output = path.join(IMAGE_DIR, `${baseName}-${width}.webp`);

    await sharp(filePath, { failOn: 'error' })
      .rotate()
      .resize({ width: targetWidth, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY, effort: 4 })
      .toFile(output);

    bytes += fs.statSync(output).size;
  }

  return bytes;
}

async function processFile(file) {
  const base = await optimizeBase(file);
  if (!base.width) return { ...base, variantBytes: 0 };

  const variantBytes = await generateVariants(file, base.width);
  return { ...base, variantBytes };
}

async function main() {
  if (!fs.existsSync(IMAGE_DIR)) {
    console.warn('  ⚠️ dist/images/instagram não encontrado; imagens não otimizadas.');
    return;
  }

  const files = fs
    .readdirSync(IMAGE_DIR)
    .filter((file) => /\.(jpe?g|png|webp)$/i.test(file) && !VARIANT_RE.test(file));

  let totalBefore = 0;
  let totalAfter = 0;
  let variantBytes = 0;
  let changed = 0;
  let failed = 0;
  let variants = 0;
  let cursor = 0;

  async function worker() {
    while (cursor < files.length) {
      const file = files[cursor];
      cursor += 1;

      try {
        const result = await processFile(file);
        totalBefore += result.before;
        totalAfter += result.after;
        variantBytes += result.variantBytes;
        variants += result.width ? RESPONSIVE_IMAGE_WIDTHS.length : 0;
        if (!result.skipped) changed += 1;
      } catch (error) {
        failed += 1;
        console.warn(`  ⚠️ Falha ao otimizar ${file}: ${error.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker));

  console.log(
    `  ✓ imagens: ${changed}/${files.length} otimizadas, ${formatKB(totalBefore)} → ${formatKB(totalAfter)}`,
  );
  console.log(
    `  ✓ variantes WebP: ${variants} arquivos em ${RESPONSIVE_IMAGE_WIDTHS.join('/')} px (${formatMB(variantBytes)} no dist)`,
  );

  const oversized = files
    .map((file) => ({ file, bytes: fs.statSync(path.join(IMAGE_DIR, file)).size }))
    .filter((item) => item.bytes > WARN_BYTES)
    .sort((a, b) => b.bytes - a.bytes);

  if (oversized.length > 0) {
    console.warn(
      `  ⚠️ ${oversized.length} imagem(ns) acima de ${formatKB(WARN_BYTES)}; maior: ${oversized[0].file} (${formatKB(oversized[0].bytes)})`,
    );
  }

  if (failed === files.length && files.length > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
