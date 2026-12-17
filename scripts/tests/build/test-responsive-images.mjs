import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isResponsiveImage,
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
