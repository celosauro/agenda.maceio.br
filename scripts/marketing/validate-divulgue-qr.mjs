/**
 * Valida os kits de divulgação:
 *  - dimensões das imagens sociais e dos impressos (300 DPI);
 *  - leitura dos QR Codes e URL esperada por peça;
 *  - tamanho final das páginas dos PDFs.
 *
 * Uso: node scripts/marketing/validate-divulgue-qr.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';
import jsQR from 'jsqr';

import { KITS, QR_URLS, SOCIAL } from '../lib/divulgue-theme.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUTPUT = path.join(ROOT, 'public', 'divulgue');

const SOCIAL_SIZES = {
  'instagram-feed-1080x1440.png': [SOCIAL.instagramFeed.width, SOCIAL.instagramFeed.height],
  'feed-1080x1350.png': [SOCIAL.feed.width, SOCIAL.feed.height],
  'story-1080x1920.png': [SOCIAL.story.width, SOCIAL.story.height],
  'x-twitter-1600x900.png': [SOCIAL.x.width, SOCIAL.x.height],
  'whatsapp-status-1080x1920.png': [SOCIAL.whatsappStatus.width, SOCIAL.whatsappStatus.height],
  'whatsapp-post-1080x1080.png': [SOCIAL.whatsappPost.width, SOCIAL.whatsappPost.height],
};

const PRINT_SIZES = {
  'flyer-a5-frente.png': [1748, 2480],
  'cartao-a6-frente.png': [1240, 1748],
  'cartaz-a4.png': [2480, 3508],
  'cartaz-a3.png': [3508, 4961],
};

const PDF_SIZES = {
  'flyer-a5-frente.pdf': ['148mm', '210mm'],
  'cartao-a6-frente.pdf': ['105mm', '148mm'],
  'cartaz-a4.pdf': ['210mm', '297mm'],
  'cartaz-a3.pdf': ['297mm', '420mm'],
};

const MM_TO_PT = 72 / 25.4;

const errors = [];
const checks = [];

function check(condition, message) {
  if (!condition) errors.push(message);
}

function record(message) {
  checks.push(message);
}

function expectedQr(file) {
  if (file.includes(`${path.sep}social${path.sep}`)) return QR_URLS.social;
  if (file.includes('flyer-')) return QR_URLS.flyer;
  if (file.includes('cartao-')) return QR_URLS.cartao;
  if (file.includes('cartaz-')) return QR_URLS.cartaz;
  return null;
}

async function decodeQr(file) {
  for (const width of [null, 1600, 1200]) {
    let image = sharp(file).ensureAlpha();
    if (width) image = image.resize({ width, kernel: 'nearest' });
    const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
    const pixels = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
    const code = jsQR(pixels, info.width, info.height, { inversionAttempts: 'attemptBoth' });
    if (code?.data) return code.data;
  }
  return null;
}

function pdfMediaBox(file) {
  const text = fs.readFileSync(file).toString('latin1');
  const match = text.match(/\/MediaBox\s*\[\s*0(?:\.0+)?\s+0(?:\.0+)?\s+([\d.]+)\s+([\d.]+)\s*\]/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2])];
}

function parseMm(value) {
  return Number.parseFloat(value) * MM_TO_PT;
}

async function validateImage(file, expectedSize, density) {
  const meta = await sharp(file).metadata();
  check(
    meta.width === expectedSize[0] && meta.height === expectedSize[1],
    `${path.relative(ROOT, file)}: esperado ${expectedSize[0]}×${expectedSize[1]}, encontrado ${meta.width}×${meta.height}`,
  );

  if (density) {
    check(
      meta.density === density,
      `${path.relative(ROOT, file)}: densidade esperada ${density} DPI, encontrada ${meta.density ?? 'ausente'}`,
    );
  }

  const qrUrl = expectedQr(file);
  check(Boolean(qrUrl), `${path.relative(ROOT, file)}: não foi possível determinar a URL do QR`);
  if (!qrUrl) return;

  const decoded = await decodeQr(file);
  check(
    decoded === qrUrl,
    `${path.relative(ROOT, file)}: QR ${decoded ? `decodificou "${decoded}"` : 'não decodificou'}; esperado "${qrUrl}"`,
  );
}

async function main() {
  check(fs.existsSync(OUTPUT), 'public/divulgue não existe; rode npm run generate:divulgue');

  for (const kit of KITS) {
    const kitDir = path.join(OUTPUT, kit.id);
    check(fs.existsSync(kitDir), `${kit.id}: pasta não encontrada`);

    for (const [name, size] of Object.entries(SOCIAL_SIZES)) {
      await validateImage(path.join(kitDir, 'social', name), size, 72);
    }

    for (const [name, size] of Object.entries(PRINT_SIZES)) {
      const file = path.join(kitDir, 'impressos', name);
      await validateImage(file, size, 300);

      const pdf = file.replace(/\.png$/, '.pdf');
      check(fs.existsSync(pdf), `${path.relative(ROOT, pdf)}: PDF não encontrado`);

      if (fs.existsSync(pdf)) {
        const box = pdfMediaBox(pdf);
        const expected = PDF_SIZES[name.replace(/\.png$/, '.pdf')];
        check(Boolean(box), `${path.relative(ROOT, pdf)}: MediaBox não encontrado`);
        check(Boolean(expected), `${path.relative(ROOT, pdf)}: tamanho esperado não configurado`);
        if (box && expected) {
          const width = parseMm(expected[0]);
          const height = parseMm(expected[1]);
          check(
            Math.abs(box[0] - width) < 1 && Math.abs(box[1] - height) < 1,
            `${path.relative(ROOT, pdf)}: página ${box[0].toFixed(1)}×${box[1].toFixed(1)} pt; esperado ${width.toFixed(1)}×${height.toFixed(1)} pt`,
          );
        }
      }
    }

    for (const name of [...Object.keys(SOCIAL_SIZES), ...Object.keys(PRINT_SIZES)]) {
      const svg = path.join(kitDir, 'fontes', name.replace(/\.png$/, '.svg'));
      check(fs.existsSync(svg), `${path.relative(ROOT, svg)}: SVG não encontrado`);
    }
  }

  if (errors.length) {
    console.error(`\n${errors.length} problema(s) encontrado(s):\n`);
    for (const error of errors) console.error(`  ✗ ${error}`);
    process.exit(1);
  }

  record(`${KITS.length} kits completos`);
  record(`${KITS.length * Object.keys(SOCIAL_SIZES).length} PNGs sociais`);
  record(`${KITS.length * Object.keys(PRINT_SIZES).length} PNGs de impressão a 300 DPI`);
  record(`${KITS.length * Object.keys(PDF_SIZES).length} PDFs em tamanho final`);
  record('QR Codes decodificados e conferidos por peça');

  console.log('\nValidação concluída:\n');
  for (const message of checks) console.log(`  ✓ ${message}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
