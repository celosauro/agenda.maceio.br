import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { createServer } from 'vite';
import {
  buildEventMetaDescription,
  buildEventMetaTitle,
  buildEvents,
} from '../../lib/events.mjs';
import {
  orderEventsForDisplay as orderStaticSponsorEvents,
  resolveSponsorState as resolveStaticSponsors,
} from '../../lib/sponsors.mjs';
import {
  orderEventsForDisplay as orderSpaSponsorEvents,
  resolveSponsorState as resolveSpaSponsors,
} from '../../../src/utils/sponsors.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function comparableEvent(event) {
  return {
    id: event.id,
    date: event.date,
    time: event.time,
    title: event.title,
    source: event.source,
    description: event.description,
    descriptionEditorial: event.descriptionEditorial ?? false,
    editorial: event.editorial,
    category: event.category,
    location: event.location,
    address: event.address,
    danceStyles: event.danceStyles ?? null,
    danceFormat: event.danceFormat ?? null,
    sponsor: event.sponsor ?? null,
  };
}

async function loadSpaEvents() {
  const server = await createServer({
    root: ROOT,
    appType: 'custom',
    server: { middlewareMode: true },
    // O teste só usa `ssrLoadModule`; desativar o scanner evita logs de
    // "server is being restarted or closed" quando o Vite é fechado.
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const module = await server.ssrLoadModule('/src/data/allEvents.ts');
    return module.allEvents;
  } finally {
    await server.close();
  }
}

test('SPA e gerador estático usam a mesma lista normalizada de eventos', async () => {
  const [spaEvents, staticEvents] = await Promise.all([loadSpaEvents(), buildEvents(ROOT)]);
  const comparableSpaEvents = spaEvents.map(comparableEvent);
  const comparableStaticEvents = staticEvents.map(comparableEvent);

  assert.equal(
    comparableSpaEvents.length,
    comparableStaticEvents.length,
    'quantidade de eventos diverge',
  );
  assert.deepEqual(
    comparableSpaEvents.map((event) => event.id),
    comparableStaticEvents.map((event) => event.id),
    'ordem ou IDs dos eventos divergem',
  );
  assert.deepEqual(
    comparableSpaEvents,
    comparableStaticEvents,
    'campos normalizados dos eventos divergem',
  );
});

test('SPA e gerador estático montam o mesmo title/description de evento', async () => {
  const server = await createServer({
    root: ROOT,
    appType: 'custom',
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const spaMeta = await server.ssrLoadModule('/src/utils/eventMeta.ts');
    const spaEvents = (await server.ssrLoadModule('/src/data/allEvents.ts')).allEvents;
    const staticEvents = buildEvents(ROOT);

    assert.equal(spaEvents.length, staticEvents.length);

    for (let index = 0; index < spaEvents.length; index += 1) {
      const spaEvent = spaEvents[index];
      const staticEvent = staticEvents[index];
      const label = `${spaEvent.id} (${spaEvent.title})`;

      assert.equal(
        spaMeta.buildEventMetaTitle(spaEvent),
        buildEventMetaTitle(staticEvent),
        `title diverge em ${label}`,
      );
      assert.equal(
        spaMeta.buildEventMetaDescription(spaEvent, 'Um Local de Teste'),
        buildEventMetaDescription(staticEvent, 'Um Local de Teste'),
        `description diverge em ${label}`,
      );
    }
  } finally {
    await server.close();
  }
});

test('SPA e gerador estático resolvem patrocínio exatamente igual', () => {
  const events = [
    {
      id: 'e1',
      title: 'Evento 1',
      date: '2026-12-20T20:00:00',
      category: 'SHOW',
    },
    {
      id: 'e2',
      title: 'Evento 2',
      date: '2026-12-21T19:00:00',
      category: 'TEATRO',
    },
    {
      id: 'e3',
      title: 'Evento 3',
      date: '2026-12-17T22:00:00',
      category: 'SHOW',
    },
  ];
  const data = {
    sponsors: [
      { id: 'a', name: 'Marca A', url: 'https://a.example/', activeUntil: '2026-12-31' },
      { id: 'b', name: 'Marca B', url: 'https://b.example/' },
    ],
    placements: [
      { id: '1', sponsorId: 'a', type: 'featured', eventId: 'e2' },
      { id: '2', sponsorId: 'b', type: 'badge', eventId: 'e1' },
      { id: '3', sponsorId: 'b', type: 'presenter' },
      { id: '4', sponsorId: 'a', type: 'badge', eventId: 'e3' },
      { id: '5', sponsorId: 'a', type: 'badge', eventId: 'orfao' },
    ],
  };
  const now = new Date('2026-12-18T04:00:00-03:00');

  const spaState = resolveSpaSponsors(events, data, now);
  const staticState = resolveStaticSponsors(events, data, now);

  assert.deepEqual(spaState, staticState, 'estado de patrocínio diverge entre SPA e estático');
  assert.deepEqual(
    orderSpaSponsorEvents(events),
    orderStaticSponsorEvents(events),
    'ordem de vitrine diverge entre SPA e estático',
  );
});

test('SPA e scripts geram o mesmo srcset das imagens responsivas', async () => {
  const server = await createServer({
    root: ROOT,
    appType: 'custom',
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const spaImages = await server.ssrLoadModule('/src/utils/responsiveImage.ts');
    const scriptImages = await import('../../lib/images.mjs');
    const samples = [
      '/images/instagram/2026-12-14-mercadodasartes31-4052200473450200594.jpg',
      '/images/instagram/foto.webp',
      '/share/home.jpg',
      'https://exemplo.com/foto.jpg',
    ];

    assert.deepEqual(
      [...spaImages.RESPONSIVE_IMAGE_WIDTHS],
      [...scriptImages.RESPONSIVE_IMAGE_WIDTHS],
      'larguras publicadas divergem',
    );

    for (const src of samples) {
      assert.equal(
        spaImages.responsiveSrcSet(src),
        scriptImages.responsiveSrcSet(src),
        `srcset diverge em ${src}`,
      );
    }
  } finally {
    await server.close();
  }
});
