import assert from 'node:assert/strict';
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
} from './lib/share-card.mjs';
import {
  HOME_SHARE_HEIGHT,
  HOME_SHARE_WIDTH,
  SHARE_HEIGHT,
  SHARE_MAX_BYTES,
  SHARE_WIDTH,
} from './lib/share-theme.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const EVENT = {
  id: 'fixture-varandinha',
  title: 'Varandinha — Alan Araújo, Diggo e DJ Alexx',
  category: 'SHOW',
  thumbnail: '/images/instagram/2026-12-01-maikaimaceio-4042644358383555146.jpg',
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
  const { buffer } = await renderCardJpeg(renderHomeCard({ eventCount: 8 }), {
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
