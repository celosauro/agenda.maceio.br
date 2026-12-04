/**
 * Reduz as imagens de eventos copiadas para o dist antes do deploy.
 *
 * Os flyers originais do Instagram chegam a 1,4 MB e são usados como LCP no
 * detalhe. Reencodamos para no máximo 1200 px de largura e qualidade 78,
 * mantendo o mesmo caminho — assim o app e as páginas estáticas continuam
 * funcionando sem mudanças de URL.
 *
 * Roda depois do `vite build` e antes de generate-static-pages.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMAGE_DIR = path.join(ROOT, 'dist/images/instagram');
const MAX_WIDTH = 1200;
const QUALITY = 78;
const WARN_BYTES = 500 * 1024;

function formatKB(bytes) {
  return `${Math.round(bytes / 1024)} KB`;
}

async function optimize(file) {
  const filePath = path.join(IMAGE_DIR, file);
  const before = fs.statSync(filePath).size;
  const extension = path.extname(file).toLowerCase();

  if (!['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) {
    return { file, before, after: before, skipped: true };
  }

  const image = sharp(filePath, { failOn: 'error' }).rotate().resize({
    width: MAX_WIDTH,
    withoutEnlargement: true,
  });

  let buffer;
  if (extension === '.png') {
    buffer = await image.png({ quality: QUALITY, compressionLevel: 9 }).toBuffer();
  } else if (extension === '.webp') {
    buffer = await image.webp({ quality: QUALITY }).toBuffer();
  } else {
    buffer = await image.jpeg({ quality: QUALITY, mozjpeg: true }).toBuffer();
  }

  // Não piorar um arquivo já pequeno/otimizado.
  if (buffer.length >= before) {
    return { file, before, after: before, skipped: true };
  }

  fs.writeFileSync(filePath, buffer);
  return { file, before, after: buffer.length, skipped: false };
}

async function main() {
  if (!fs.existsSync(IMAGE_DIR)) {
    console.warn('  ⚠️ dist/images/instagram não encontrado; imagens não otimizadas.');
    return;
  }

  const files = fs
    .readdirSync(IMAGE_DIR)
    .filter((file) => /\.(jpe?g|png|webp)$/i.test(file));

  let totalBefore = 0;
  let totalAfter = 0;
  let changed = 0;
  let failed = 0;

  for (const file of files) {
    try {
      const result = await optimize(file);
      totalBefore += result.before;
      totalAfter += result.after;
      if (!result.skipped) changed += 1;
    } catch (error) {
      failed += 1;
      console.warn(`  ⚠️ Falha ao otimizar ${file}: ${error.message}`);
    }
  }

  console.log(
    `  ✓ imagens: ${changed}/${files.length} otimizadas, ${formatKB(totalBefore)} → ${formatKB(totalAfter)}`,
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
