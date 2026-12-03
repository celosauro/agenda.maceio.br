/**
 * Gera o fallback estático public/og-image.png a partir do template da home.
 * O build de produção gera a versão dinâmica em dist/share/home-<hash>.jpg;
 * este arquivo cobre o modo dev e qualquer consumidor que ainda peça
 * /og-image.png diretamente.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderCardPng, renderHomeCard } from './lib/share-card.mjs';
import {
  HOME_SHARE_HEIGHT,
  HOME_SHARE_WIDTH,
} from './lib/share-theme.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function main() {
  const png = await renderCardPng(renderHomeCard({ eventCount: 0 }), {
    width: HOME_SHARE_WIDTH,
    height: HOME_SHARE_HEIGHT,
  });
  const output = path.join(ROOT, 'public/og-image.png');

  fs.writeFileSync(output, png);
  console.log(`  ✓ public/og-image.png (${Math.round(png.length / 1024)} KB)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
