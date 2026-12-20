import assert from 'node:assert/strict';
import test from 'node:test';

import sharp from 'sharp';

import {
  isResponsiveImage,
  readImageSize,
  RESPONSIVE_IMAGE_WIDTHS,
  responsivePreloadHref,
  responsiveSrcSet,
  responsiveVariantPath,
} from '../../lib/images.mjs';

test('reconhece apenas flyers locais de /images/instagram', () => {
  assert.equal(isResponsiveImage('/images/instagram/foto.jpg'), true);
  assert.equal(isResponsiveImage('/images/instagram/foto.jpeg'), true);
  assert.equal(isResponsiveImage('/images/instagram/foto.png'), true);
  assert.equal(isResponsiveImage('/images/instagram/foto.webp'), true);
  assert.equal(isResponsiveImage('/share/home.jpg'), false);
  assert.equal(isResponsiveImage('https://exemplo.com/foto.jpg'), false);
  assert.equal(isResponsiveImage('/images/instagram/sub/foto.jpg'), false);
  assert.equal(isResponsiveImage(null), false);
});

test('variantes seguem o padrão <nome>-<largura>.webp', () => {
  assert.equal(
    responsiveVariantPath('/images/instagram/foto.jpg', 640),
    '/images/instagram/foto-640.webp',
  );
  assert.equal(responsiveVariantPath('/share/home.jpg', 640), null);
  assert.equal(responsivePreloadHref('/images/instagram/foto.png'), '/images/instagram/foto-640.webp');
});

test('srcset cobre todas as larguras publicadas', () => {
  const srcset = responsiveSrcSet('/images/instagram/foto.jpg');
  assert.ok(srcset);

  const candidates = srcset.split(', ');
  assert.equal(candidates.length, RESPONSIVE_IMAGE_WIDTHS.length);
  assert.deepEqual(
    candidates.map((candidate) => candidate.split(' ')[1]),
    RESPONSIVE_IMAGE_WIDTHS.map((width) => `${width}w`),
  );
  assert.equal(responsiveSrcSet('/share/home.jpg'), null);
});

test('readImageSize lê a proporção real de JPEG, PNG e WebP', async () => {
  const cases = [
    // Flyer quadrado de carrossel e capa 9:16 de vídeo (casos reais).
    { width: 1122, height: 1119, format: 'jpeg', options: {} },
    { width: 941, height: 1672, format: 'jpeg', options: { progressive: true } },
    { width: 300, height: 375, format: 'png', options: {} },
    { width: 320, height: 569, format: 'webp', options: {} },
    { width: 320, height: 569, format: 'webp', options: { lossless: true } },
  ];

  for (const { width, height, format, options } of cases) {
    const buffer = await sharp({
      create: { width, height, channels: 3, background: '#e11d48' },
    })
      [format](options)
      .toBuffer();
    assert.deepEqual(readImageSize(buffer), { width, height }, `${format} ${width}x${height}`);
  }
});

test('readImageSize devolve null para conteúdo desconhecido', () => {
  assert.equal(readImageSize(null), null);
  assert.equal(readImageSize(Buffer.from('não é imagem, só texto qualquer aqui')), null);
});
