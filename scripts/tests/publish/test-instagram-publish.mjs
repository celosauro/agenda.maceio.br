import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import sharp from 'sharp';

import {
  InstagramApiError,
  createCarouselItem,
  createCarouselContainer,
  getContainerStatus,
  waitForContainer,
  publishContainer,
  getMediaPermalink,
  listRecentMedia,
} from '../../lib/instagram-api.mjs';
import {
  loadPublishPlan,
  isStale,
  todayInMaceio,
  parseAltText,
  normalizeBaseUrl,
  findDuplicateMedia,
  readState,
  writeState,
  upsertStateEntry,
  stateEntryFor,
  applyPublishReport,
} from '../../lib/instagram-publish.mjs';
import { parseArgs as parseCarouselArgs, emptyWindowExitCode } from '../../lib/carousel-run.mjs';

const tempDirs = [];

after(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const JPEG = await sharp({
  create: { width: 1080, height: 1350, channels: 3, background: { r: 240, g: 120, b: 180 } },
})
  .jpeg({ quality: 60 })
  .toBuffer();

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function writeFixture({
  kind = 'today',
  referenceDate = '2026-12-15',
  windowEnd,
  preview = false,
  caption = 'Legenda de teste\n\n#Maceio',
  altText,
  slideFiles = ['slide-01-capa.jpg', 'slide-02-evento-teste.jpg', 'slide-03-cta.jpg'],
  mutateManifest,
} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-publish-'));
  tempDirs.push(dir);

  const end = windowEnd ?? (kind === 'weekend' ? '2026-12-20' : referenceDate);
  const slides = slideFiles.map((file, index) => ({
    index: index + 1,
    file,
    bytes: JPEG.length,
    type: ['cover', 'event', 'cta'][index] || 'event',
    alt: `Texto alternativo ${index + 1}.`,
  }));

  const manifest = {
    generatedAt: '2026-12-15T12:00:00.000Z',
    kind,
    referenceDate,
    preview,
    window: { start: referenceDate, end, label: 'Teste' },
    siteUrl: 'https://agenda.maceio.br',
    agendaUrl: 'https://agenda.maceio.br/teste/',
    totalSlides: slides.length,
    slides,
  };
  if (mutateManifest) mutateManifest(manifest);

  for (const file of slideFiles) fs.writeFileSync(path.join(dir, file), JPEG);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(path.join(dir, 'caption.txt'), caption);
  fs.writeFileSync(
    path.join(dir, 'alt-text.txt'),
    altText ?? slides.map((slide) => `${slide.file}\n${slide.alt}`).join('\n\n'),
  );

  return { dir, manifest, slides };
}

// ---------------------------------------------------------------------------
// instagram-api: payloads e polling
// ---------------------------------------------------------------------------

test('createCarouselItem envia image_url, alt_text e is_carousel_item', async () => {
  const calls = [];
  const id = await createCarouselItem({
    userId: '1784',
    token: 'tok-secreto',
    version: 'v27.0',
    imageUrl: 'https://agenda.maceio.br/social/a.jpg',
    altText: 'Flyer do evento.',
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      return jsonResponse({ id: '111' });
    },
  });

  assert.equal(id, '111');
  assert.equal(calls[0].url, 'https://graph.instagram.com/v27.0/1784/media');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok-secreto');
  assert.ok(!calls[0].url.includes('tok-secreto'));
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    image_url: 'https://agenda.maceio.br/social/a.jpg',
    is_carousel_item: true,
    alt_text: 'Flyer do evento.',
  });
});

test('createCarouselItem repete só erro transitório e nunca expõe o token no erro', async () => {
  let calls = 0;
  const sleeps = [];

  const id = await createCarouselItem({
    userId: '1784',
    token: 'tok-secreto',
    imageUrl: 'https://x/a.jpg',
    altText: 'alt',
    retries: 2,
    retryDelayMs: 10,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) {
        return jsonResponse({ error: { message: 'temporário', code: 1 } }, 500);
      }
      return jsonResponse({ id: '222' });
    },
  });

  assert.equal(id, '222');
  assert.equal(calls, 2);
  assert.deepEqual(sleeps, [10]);

  let failedCalls = 0;
  await assert.rejects(
    () =>
      createCarouselItem({
        userId: '1784',
        token: 'tok-secreto',
        imageUrl: 'https://x/a.jpg',
        altText: 'alt',
        retries: 2,
        sleep: async () => {},
        fetchImpl: async () => {
          failedCalls += 1;
          return jsonResponse(
            {
              error: {
                error_user_msg: 'A imagem não pôde ser baixada.',
                message: 'raw',
                code: 9004,
                error_subcode: 2207052,
                fbtrace_id: 'trace-1',
              },
            },
            400,
          );
        },
      }),
    (error) => {
      assert.ok(error instanceof InstagramApiError);
      assert.match(error.message, /A imagem não pôde ser baixada/);
      assert.equal(error.status, 400);
      assert.equal(error.code, 9004);
      assert.equal(error.subcode, 2207052);
      assert.equal(error.fbtraceId, 'trace-1');
      assert.ok(!error.message.includes('tok-secreto'));
      return true;
    },
  );
  assert.equal(failedCalls, 1);
});

test('createCarouselContainer envia CAROUSEL, children e caption', async () => {
  let captured;
  const id = await createCarouselContainer({
    userId: '1784',
    token: 'tok',
    children: ['1', '2', '3'],
    caption: 'Legenda',
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init };
      return jsonResponse({ id: 'carrossel-1' });
    },
  });

  assert.equal(id, 'carrossel-1');
  assert.equal(captured.init.method, 'POST');
  assert.deepEqual(JSON.parse(captured.init.body), {
    media_type: 'CAROUSEL',
    children: '1,2,3',
    caption: 'Legenda',
  });
});

test('waitForContainer consulta status até FINISHED', async () => {
  const statuses = ['IN_PROGRESS', 'IN_PROGRESS', 'FINISHED'];
  const calls = [];

  const status = await waitForContainer({
    containerId: 'c1',
    token: 'tok',
    version: 'v27.0',
    retries: 0,
    sleep: async () => {},
    intervalMs: 1,
    fetchImpl: async (url) => {
      calls.push(new URL(String(url)));
      return jsonResponse({ status_code: statuses[calls.length - 1] });
    },
  });

  assert.equal(status, 'FINISHED');
  assert.equal(calls.length, 3);
  assert.equal(calls[0].pathname, '/v27.0/c1');
  assert.equal(calls[0].searchParams.get('fields'), 'status_code');
});

test('waitForContainer lança erro em ERROR e em timeout', async () => {
  await assert.rejects(
    () =>
      waitForContainer({
        containerId: 'c-erro',
        token: 'tok',
        retries: 0,
        sleep: async () => {},
        fetchImpl: async () => jsonResponse({ status_code: 'ERROR' }),
      }),
    (error) => error instanceof InstagramApiError && /ERROR/.test(error.message),
  );

  let calls = 0;
  await assert.rejects(
    () =>
      waitForContainer({
        containerId: 'c-lento',
        token: 'tok',
        retries: 0,
        attempts: 2,
        intervalMs: 1,
        sleep: async () => {},
        fetchImpl: async () => {
          calls += 1;
          return jsonResponse({ status_code: 'IN_PROGRESS' });
        },
      }),
    (error) => error instanceof InstagramApiError && /Tempo esgotado/.test(error.message),
  );
  assert.equal(calls, 2);
});

test('publishContainer não repete media_publish em erro 500 nem em falha de rede', async () => {
  let serverCalls = 0;
  await assert.rejects(
    () =>
      publishContainer({
        userId: '1784',
        token: 'tok',
        creationId: 'c1',
        retries: 3,
        retryDelayMs: 1,
        sleep: async () => {},
        fetchImpl: async () => {
          serverCalls += 1;
          return jsonResponse({ error: { message: 'boom', code: 1 } }, 500);
        },
      }),
    (error) => error instanceof InstagramApiError && error.status === 500,
  );
  assert.equal(serverCalls, 1);

  let networkCalls = 0;
  await assert.rejects(
    () =>
      publishContainer({
        userId: '1784',
        token: 'tok',
        creationId: 'c1',
        retries: 3,
        retryDelayMs: 1,
        sleep: async () => {},
        fetchImpl: async () => {
          networkCalls += 1;
          throw new Error('fetch failed');
        },
      }),
    (error) => error instanceof InstagramApiError && /Falha de rede/.test(error.message),
  );
  assert.equal(networkCalls, 1);
});

test('publishContainer, getMediaPermalink e listRecentMedia usam os endpoints certos', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('media_publish')) return jsonResponse({ id: 'media-9' });
    if (String(url).includes('fields=permalink')) {
      return jsonResponse({ permalink: 'https://www.instagram.com/p/abc/' });
    }
    return jsonResponse({
      data: [{ id: 'm1', caption: 'oi', timestamp: '2026-12-15T12:00:00+0000', permalink: 'p' }],
    });
  };

  const published = await publishContainer({
    userId: '1784',
    token: 'tok',
    version: 'v27.0',
    creationId: 'c1',
    fetchImpl,
  });
  assert.equal(published.mediaId, 'media-9');
  assert.equal(calls[0].url, 'https://graph.instagram.com/v27.0/1784/media_publish');
  assert.deepEqual(JSON.parse(calls[0].init.body), { creation_id: 'c1' });

  const permalink = await getMediaPermalink({
    mediaId: 'media-9',
    token: 'tok',
    version: 'v27.0',
    retries: 0,
    fetchImpl,
  });
  assert.equal(permalink, 'https://www.instagram.com/p/abc/');
  assert.match(calls[1].url, /\/v27\.0\/media-9\?fields=permalink$/);

  const recent = await listRecentMedia({
    userId: '1784',
    token: 'tok',
    version: 'v27.0',
    limit: 5,
    retries: 0,
    fetchImpl,
  });
  assert.equal(recent.length, 1);
  assert.match(calls[2].url, /\/1784\/media\?fields=id,caption,timestamp,permalink&limit=5$/);

  let statusCalls = 0;
  const status = await getContainerStatus({
    containerId: 'cont-1',
    token: 'tok',
    version: 'v27.0',
    retries: 0,
    fetchImpl: async (url) => {
      statusCalls += 1;
      assert.match(String(url), /\/v27\.0\/cont-1\?fields=status_code$/);
      return jsonResponse({ status_code: 'FINISHED' });
    },
  });
  assert.equal(status.status, 'FINISHED');
  assert.equal(statusCalls, 1);
});

// ---------------------------------------------------------------------------
// instagram-publish: validação do plano
// ---------------------------------------------------------------------------

test('loadPublishPlan valida um carrossel today completo', async () => {
  const { dir } = writeFixture({ kind: 'today', referenceDate: '2026-12-15' });
  const plan = await loadPublishPlan({ dir, siteUrl: 'https://agenda.maceio.br' });

  assert.equal(plan.kind, 'today');
  assert.equal(plan.referenceDate, '2026-12-15');
  assert.equal(plan.key, 'today:2026-12-15');
  assert.equal(plan.caption, 'Legenda de teste\n\n#Maceio');
  assert.equal(plan.slides.length, 3);
  assert.equal(plan.slides[0].width, 1080);
  assert.equal(plan.slides[0].height, 1350);
  assert.equal(plan.slides[0].alt, 'Texto alternativo 1.');
  assert.equal(
    plan.slides[0].imageUrl,
    'https://agenda.maceio.br/social/today/2026-12-15/slide-01-capa.jpg',
  );
  assert.equal(plan.baseUrl, 'https://agenda.maceio.br/social/today/2026-12-15/');
});

test('loadPublishPlan aceita weekend com base-url própria normalizada', async () => {
  const { dir } = writeFixture({
    kind: 'weekend',
    referenceDate: '2026-12-18',
    windowEnd: '2026-12-20',
  });
  const plan = await loadPublishPlan({ dir, baseUrl: 'https://cdn.example.com/lote-1' });

  assert.equal(plan.kind, 'weekend');
  assert.equal(plan.key, 'weekend:2026-12-18');
  assert.equal(plan.baseUrl, 'https://cdn.example.com/lote-1/');
  assert.equal(
    plan.slides[2].imageUrl,
    'https://cdn.example.com/lote-1/slide-03-cta.jpg',
  );
});

test('loadPublishPlan rejeita kind divergente, preview e diretório sem manifest', async () => {
  const { dir } = writeFixture({ kind: 'weekend', referenceDate: '2026-12-18' });

  await assert.rejects(
    () => loadPublishPlan({ dir, kind: 'today' }),
    /não confere com manifest\.kind/,
  );

  const previewFixture = writeFixture({ preview: true });
  await assert.rejects(() => loadPublishPlan({ dir: previewFixture.dir }), /preview/);

  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-empty-'));
  tempDirs.push(emptyDir);
  await assert.rejects(() => loadPublishPlan({ dir: emptyDir }), /manifest\.json não encontrado/);
});

test('loadPublishPlan aplica os limites do Instagram', async () => {
  const longCaption = writeFixture({ caption: 'x'.repeat(2201) });
  await assert.rejects(() => loadPublishPlan({ dir: longCaption.dir }), /limite de 2200/);

  const missingAlt = writeFixture({
    altText:
      'slide-01-capa.jpg\nTexto alternativo 1.\n\nslide-02-evento-teste.jpg\nTexto alternativo 2.',
  });
  await assert.rejects(
    () => loadPublishPlan({ dir: missingAlt.dir }),
    /Texto alternativo ausente para slide-03-cta\.jpg/,
  );

  const mismatchAlt = writeFixture({
    altText: [
      ['slide-01-capa.jpg', 'Texto alternativo 1.'],
      ['slide-02-evento-teste.jpg', 'Outro texto.'],
      ['slide-03-cta.jpg', 'Texto alternativo 3.'],
    ]
      .map(([file, alt]) => `${file}\n${alt}`)
      .join('\n\n'),
  });
  await assert.rejects(
    () => loadPublishPlan({ dir: mismatchAlt.dir }),
    /manifest\.alt difere de alt-text\.txt/,
  );

  const wrongKind = writeFixture({ mutateManifest: (m) => (m.kind = 'stories') });
  await assert.rejects(() => loadPublishPlan({ dir: wrongKind.dir }), /manifest\.kind inválido/);

  const tooManySlides = writeFixture({
    mutateManifest: (m) => {
      m.slides = Array.from({ length: 11 }, (_, i) => ({ ...m.slides[0], index: i + 1 }));
    },
  });
  await assert.rejects(
    () => loadPublishPlan({ dir: tooManySlides.dir }),
    /aceita de 3 a 10/,
  );

  const wrongAspect = writeFixture();
  await assert.rejects(
    () =>
      loadPublishPlan({
        dir: wrongAspect.dir,
        inspectImage: async () => ({ format: 'jpeg', width: 1080, height: 2000 }),
      }),
    /fora de 4:5/,
  );

  const notJpeg = writeFixture();
  await assert.rejects(
    () =>
      loadPublishPlan({
        dir: notJpeg.dir,
        inspectImage: async () => ({ format: 'png', width: 1080, height: 1350 }),
      }),
    /não é JPEG/,
  );

  const wrongBytes = writeFixture({
    mutateManifest: (m) => {
      m.slides[0].bytes = JPEG.length + 10;
    },
  });
  await assert.rejects(
    () => loadPublishPlan({ dir: wrongBytes.dir }),
    /difere do manifest/,
  );
});

test('parseAltText e normalizeBaseUrl', () => {
  const map = parseAltText('a.jpg\nAlt A.\n\nb.jpg\nAlt B.\n');
  assert.equal(map.get('a.jpg'), 'Alt A.');
  assert.equal(map.get('b.jpg'), 'Alt B.');
  assert.equal(normalizeBaseUrl('https://x.test/base'), 'https://x.test/base/');
  assert.equal(normalizeBaseUrl('https://x.test/base///'), 'https://x.test/base/');
});

// ---------------------------------------------------------------------------
// frescor, duplicatas e estado
// ---------------------------------------------------------------------------

test('todayInMaceio respeita o fuso de Maceió', () => {
  assert.equal(todayInMaceio(new Date('2026-12-16T02:00:00Z')), '2026-12-15');
  assert.equal(todayInMaceio(new Date('2026-12-16T03:00:00Z')), '2026-12-16');
});

test('isStale: today vale só no próprio dia; weekend até o fim da janela', () => {
  const todayPlan = { kind: 'today', referenceDate: '2026-12-15', window: { end: '2026-12-15' } };
  assert.equal(isStale(todayPlan, new Date('2026-12-15T15:00:00Z')), false);
  assert.equal(isStale(todayPlan, new Date('2026-12-16T03:00:00Z')), true);

  const weekendPlan = {
    kind: 'weekend',
    referenceDate: '2026-12-18',
    window: { end: '2026-12-20' },
  };
  assert.equal(isStale(weekendPlan, new Date('2026-12-20T15:00:00Z')), false);
  assert.equal(isStale(weekendPlan, new Date('2026-12-21T03:00:00Z')), true);
});

test('findDuplicateMedia detecta legenda igual e cabeçalho recente, ignorando post antigo', () => {
  const plan = {
    caption:
      'ROLA HOJE EM MACEIÓ\nTerça, 15 de dezembro · 5 eventos\n\n' +
      '• 15/12 14h Leviticus: Ritual de Sangue @artepajucara\n' +
      '• 15/12 15h Belchior: Alucinação @artepajucara\n\n#Maceio',
  };
  const now = new Date('2026-12-15T15:00:00Z');
  const normalized = plan.caption.replace(/\s+/g, ' ').trim();

  const exact = findDuplicateMedia({
    plan,
    now,
    recentMedia: [
      {
        id: 'm1',
        caption: `  ${plan.caption.replace(/\n/g, '  \n')}  `,
        timestamp: '2026-12-15T11:00:00+0000',
      },
    ],
  });
  assert.equal(exact.id, 'm1');

  const recentHead = findDuplicateMedia({
    plan,
    now,
    recentMedia: [
      {
        id: 'm2',
        caption: `${normalized} (editado depois)`,
        timestamp: '2026-12-15T13:00:00+0000',
      },
    ],
  });
  assert.equal(recentHead.id, 'm2');

  const oldHead = findDuplicateMedia({
    plan,
    now,
    recentMedia: [
      {
        id: 'm3',
        caption: `${normalized} (antigo)`,
        timestamp: '2026-12-10T13:00:00+0000',
      },
    ],
  });
  assert.equal(oldHead, null);

  const different = findDuplicateMedia({
    plan,
    now,
    recentMedia: [
      {
        id: 'm4',
        caption: 'FIM DE SEMANA EM MACEIÓ\n18 a 20 de dezembro · 12 eventos\n\n#Maceio',
        timestamp: '2026-12-15T13:00:00+0000',
      },
    ],
  });
  assert.equal(different, null);
});

test('estado: lê, grava ordenado, faz upsert e aplica relatório', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-state-'));
  tempDirs.push(dir);
  const statePath = path.join(dir, 'instagram-posts.json');

  assert.deepEqual(readState(statePath), {});

  const plan = {
    kind: 'today',
    referenceDate: '2026-12-15',
    window: { start: '2026-12-15', end: '2026-12-15' },
    agendaUrl: 'https://agenda.maceio.br/eventos-hoje/',
    slides: [{ file: 'a' }, { file: 'b' }, { file: 'c' }],
    key: 'today:2026-12-15',
  };

  const entry = stateEntryFor({
    plan,
    mediaId: 'med-1',
    permalink: 'https://www.instagram.com/p/xyz/',
    publishedAt: '2026-12-15T12:00:00.000Z',
    recovered: true,
  });
  assert.equal(entry.key, 'today:2026-12-15');
  assert.equal(entry.recovered, true);

  upsertStateEntry(statePath, entry);
  upsertStateEntry(statePath, { ...entry, key: 'weekend:2026-12-18', kind: 'weekend' });

  const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  assert.deepEqual(Object.keys(saved), ['today:2026-12-15', 'weekend:2026-12-18']);
  assert.equal(readState(statePath)['today:2026-12-15'].mediaId, 'med-1');
  assert.ok(fs.readFileSync(statePath, 'utf8').endsWith('\n'));

  writeState(statePath, { 'b:1': { key: 'b:1' }, 'a:1': { key: 'a:1' } });
  assert.deepEqual(Object.keys(readState(statePath)), ['a:1', 'b:1']);

  const reportPath = path.join(dir, 'report.json');
  fs.writeFileSync(reportPath, JSON.stringify({ status: 'published', stateEntry: entry }));
  const applied = applyPublishReport({ reportPath, statePath });
  assert.equal(applied.updated, true);
  assert.equal(readState(statePath)['today:2026-12-15'].mediaId, 'med-1');

  const skipReport = path.join(dir, 'skip.json');
  fs.writeFileSync(skipReport, JSON.stringify({ status: 'skip', reason: 'stale' }));
  const skipped = applyPublishReport({ reportPath: skipReport, statePath });
  assert.equal(skipped.updated, false);

  const invalidState = path.join(dir, 'invalido.json');
  fs.writeFileSync(invalidState, '[1,2]');
  assert.throws(() => readState(invalidState), /Estado inválido/);
});

// ---------------------------------------------------------------------------
// carousel-run: --allow-empty
// ---------------------------------------------------------------------------

test('parseArgs do carrossel aceita --allow-empty e mantém o padrão false', () => {
  const config = { scriptName: 'carousel:today' };
  const withFlag = parseCarouselArgs(config, ['--allow-empty']);
  const withoutFlag = parseCarouselArgs(config, []);

  assert.equal(withFlag.allowEmpty, true);
  assert.equal(withoutFlag.allowEmpty, false);
  assert.equal(emptyWindowExitCode(true), 0);
  assert.equal(emptyWindowExitCode(false), 1);
});

test('stateEntryFor grava campaignId só quando o post é de campanha patrocinada', () => {
  const plan = {
    kind: 'today',
    referenceDate: '2026-12-15',
    window: { start: '2026-12-15', end: '2026-12-15' },
    agendaUrl: 'https://agenda.maceio.br/eventos-hoje/',
    slides: [{ file: 'a' }],
    key: 'today:2026-12-15',
  };
  assert.equal('campaignId' in stateEntryFor({ plan, mediaId: '1' }), false);
  assert.equal(stateEntryFor({ plan, mediaId: '1', campaignId: 'festa-x' }).campaignId, 'festa-x');
});
