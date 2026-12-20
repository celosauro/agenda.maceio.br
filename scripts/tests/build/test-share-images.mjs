import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

import {
  flyerToDataUri,
  renderCardJpeg,
  renderEventCard,
  renderFallbackCard,
  renderHomeCard,
  shareHash,
} from '../../lib/share-card.mjs';
import {
  HOME_SHARE_HEIGHT,
  HOME_SHARE_WIDTH,
  SHARE_HEIGHT,
  SHARE_MAX_BYTES,
  SHARE_WIDTH,
} from '../../lib/share-theme.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const EVENT = {
  id: 'fixture-varandinha',
  title: 'Varandinha — Alan Araújo, Diggo e DJ Alexx',
  category: 'SHOW',
  thumbnail: '/scripts/fixtures/flyer.svg',
  date: '2026-12-04T22:00:00',
  time: '22:00',
  description: 'Abertura de verão no Maikai.',
  location: 'Maikai Maceió',
  address: 'Jatiúca · Maceió, AL',
  price: 30,
  priceNote: 'A partir de R$ 30',
};

const FALLBACK_EVENT = {
  ...EVENT,
  id: 'fixture-sem-flyer',
  thumbnail: '',
  title: 'Sábado no Maikai',
};

async function assertShareJpeg(buffer, expectedWidth = SHARE_WIDTH, expectedHeight = SHARE_HEIGHT) {
  const metadata = await sharp(buffer).metadata();
  assert.equal(metadata.width, expectedWidth, 'largura do card');
  assert.equal(metadata.height, expectedHeight, 'altura do card');
  assert.equal(metadata.format, 'jpeg', 'formato do card');
  assert.ok(
    buffer.length <= SHARE_MAX_BYTES,
    `card com ${Math.round(buffer.length / 1024)} KB acima do limite`,
  );
}

test('home gera JPEG 1200×1200 dentro do orçamento', async () => {
  const { buffer } = await renderCardJpeg(renderHomeCard(), {
    width: HOME_SHARE_WIDTH,
    height: HOME_SHARE_HEIGHT,
  });
  await assertShareJpeg(buffer, HOME_SHARE_WIDTH, HOME_SHARE_HEIGHT);
});

test('evento com flyer gera JPEG 1200×630 dentro do orçamento', async () => {
  const flyer = await flyerToDataUri(EVENT.thumbnail, ROOT);
  assert.ok(flyer.startsWith('data:image/jpeg;base64,'), 'flyer convertido para JPEG');

  const { buffer } = await renderCardJpeg(renderEventCard(EVENT, flyer));
  await assertShareJpeg(buffer);
});

test('evento sem flyer usa o fallback tipográfico', async () => {
  const { buffer } = await renderCardJpeg(renderFallbackCard(FALLBACK_EVENT));
  await assertShareJpeg(buffer);
});

test('evento sem endereço ou horário não quebra o card', async () => {
  const flyer = await flyerToDataUri(EVENT.thumbnail, ROOT);
  const { buffer } = await renderCardJpeg(
    renderEventCard(
      {
        ...EVENT,
        address: '',
        time: null,
        price: null,
        priceNote: null,
      },
      flyer,
    ),
  );
  await assertShareJpeg(buffer);
});

test('hash muda quando o conteúdo muda', () => {
  const first = shareHash(`${EVENT.id}|${EVENT.title}`);
  const second = shareHash(`${EVENT.id}|${EVENT.title} atualizado`);
  assert.notEqual(first, second);
  assert.equal(first.length, 10);
});

/** Flyer 9:16 com faixa vermelha no topo, azul embaixo e cinza no meio. */
async function writeStoryFlyer() {
  const band = (color) => ({ create: { width: 720, height: 160, channels: 3, background: color } });
  const flyer = await sharp({
    create: { width: 720, height: 1280, channels: 3, background: '#808080' },
  })
    .composite([
      { input: await sharp(band('#ff0000')).png().toBuffer(), top: 0, left: 0 },
      { input: await sharp(band('#0000ff')).png().toBuffer(), top: 1120, left: 0 },
    ])
    .png()
    .toBuffer();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flyer-'));
  fs.writeFileSync(path.join(dir, 'story.png'), flyer);
  return dir;
}

async function pixelAt(dataUri, x, y) {
  const buffer = Buffer.from(dataUri.split(',')[1], 'base64');
  const { data, info } = await sharp(buffer).raw().toBuffer({ resolveWithObject: true });
  const offset = (y * info.width + x) * info.channels;
  return { info, rgb: [data[offset], data[offset + 1], data[offset + 2]] };
}

test('fit contain mantém o flyer story inteiro no slide 4:5', async () => {
  const dir = await writeStoryFlyer();
  const options = { width: 1080, height: 1350 };

  const contained = await flyerToDataUri('/story.png', dir, { ...options, fit: 'contain' });
  const top = await pixelAt(contained, 540, 40);
  const bottom = await pixelAt(contained, 540, 1310);
  assert.equal(top.info.width, 1080);
  assert.equal(top.info.height, 1350);
  assert.ok(top.rgb[0] > 200 && top.rgb[2] < 60, `topo deveria ser vermelho: ${top.rgb}`);
  assert.ok(bottom.rgb[2] > 200 && bottom.rgb[0] < 60, `base deveria ser azul: ${bottom.rgb}`);

  // Padrão continua `cover`: as faixas das pontas são cortadas.
  const covered = await flyerToDataUri('/story.png', dir, options);
  const coveredTop = await pixelAt(covered, 540, 40);
  assert.ok(Math.abs(coveredTop.rgb[0] - coveredTop.rgb[2]) < 30, `cover deveria cortar o topo: ${coveredTop.rgb}`);

  fs.rmSync(dir, { recursive: true, force: true });
});
