import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_MAX_CAROUSEL_IMAGES,
  collectMediaSlides,
  isCarousel,
} from '../../lib/instagram-media.js';
import { imageFilename } from '../../lib/normalize.js';

const sidecar = {
  id: '4042523830209017989',
  shortCode: 'DgZ7gFfqPiF',
  type: 'Sidecar',
  timestamp: '2026-12-01T12:00:15.000Z',
  displayUrl: 'https://cdn.example/1.jpg',
  images: ['https://cdn.example/1.jpg', 'https://cdn.example/2.jpg', 'https://cdn.example/3.jpg'],
  childPosts: [
    { id: 'a', type: 'Image', displayUrl: 'https://cdn.example/1.jpg' },
    { id: 'b', type: 'Video', displayUrl: 'https://cdn.example/2.jpg' },
    { id: 'c', type: 'Image', displayUrl: 'https://cdn.example/3.jpg' },
  ],
};

test('lista os slides do carrossel na ordem de childPosts', () => {
  const slides = collectMediaSlides(sidecar);

  assert.equal(slides.length, 3);
  assert.deepEqual(
    slides.map((slide) => slide.url),
    ['https://cdn.example/1.jpg', 'https://cdn.example/2.jpg', 'https://cdn.example/3.jpg'],
  );
  assert.deepEqual(
    slides.map((slide) => slide.index),
    [1, 2, 3],
  );
  assert.equal(slides[1].mediaType, 'Video');
  assert.equal(slides[1].mediaId, 'b');
});

test('usa images quando childPosts não existe', () => {
  const slides = collectMediaSlides({
    shortCode: 'abc',
    images: ['https://cdn.example/a.jpg', 'https://cdn.example/b.jpg'],
  });

  assert.deepEqual(
    slides.map((slide) => slide.url),
    ['https://cdn.example/a.jpg', 'https://cdn.example/b.jpg'],
  );
});

test('cai para displayUrl em post de imagem única', () => {
  const slides = collectMediaSlides({
    shortCode: 'abc',
    type: 'Image',
    displayUrl: 'https://cdn.example/single.jpg',
  });

  assert.equal(slides.length, 1);
  assert.equal(slides[0].index, 1);
  assert.equal(slides[0].url, 'https://cdn.example/single.jpg');
  assert.equal(isCarousel({ type: 'Image', displayUrl: 'https://cdn.example/single.jpg' }), false);
});

test('deduplica URLs repetidas e respeita o limite de slides', () => {
  const many = Array.from({ length: 14 }, (_, index) => ({
    displayUrl: `https://cdn.example/${index}.jpg`,
    type: 'Image',
  }));

  const slides = collectMediaSlides({ childPosts: many });

  assert.equal(slides.length, DEFAULT_MAX_CAROUSEL_IMAGES);
  assert.equal(isCarousel({ childPosts: many }), true);

  const duplicated = collectMediaSlides({
    childPosts: [
      { displayUrl: 'https://cdn.example/1.jpg' },
      { displayUrl: 'https://cdn.example/1.jpg' },
      { displayUrl: 'https://cdn.example/2.jpg' },
    ],
  });

  assert.deepEqual(
    duplicated.map((slide) => slide.url),
    ['https://cdn.example/1.jpg', 'https://cdn.example/2.jpg'],
  );
});

test('ignora entradas sem URL utilizável', () => {
  assert.deepEqual(collectMediaSlides({}), []);
  assert.deepEqual(
    collectMediaSlides({ childPosts: [{ type: 'Video' }] }),
    [],
  );
});

test('nome do arquivo ganha sufixo apenas para slides 2+', () => {
  const base = {
    timestamp: '2026-12-01T12:00:00.000Z',
    username: 'teatrodeodoro',
    mediaId: '4042523830209017989',
    url: 'https://cdn.example/foto.jpg?token=1',
  };

  assert.equal(imageFilename({ ...base, index: 1 }), '2026-12-01-teatrodeodoro-4042523830209017989.jpg');
  assert.equal(imageFilename({ ...base, index: 3 }), '2026-12-01-teatrodeodoro-4042523830209017989-s3.jpg');
});
