import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { createServer } from 'vite';
import { buildEvents } from '../../lib/events.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const base = {
  category: 'SHOW',
  date: '2027-01-02',
  time: '20:00',
  location: 'Local',
  address: 'Maceió - AL',
  description: 'legenda',
  source: 'instagram',
};

const FIXTURES = {
  'instagram-events': [
    // Sobreviventes de um dedupe: a curadoria ainda usa os ids antigos.
    { ...base, id: 'novo', title: 'Título coletado', mergedIds: ['antigo'] },
    // A curadoria do id atual vence a do alias.
    { ...base, id: 'direto', title: 'Outro título', mergedIds: ['antigo-direto'] },
    // Um alias que voltou a existir como evento não empresta curadoria.
    { ...base, id: 'vivo', title: 'Evento vivo', time: '21:00' },
    { ...base, id: 'herdeiro', title: 'Evento herdeiro', time: '22:00', mergedIds: ['vivo'] },
  ],
  'editorial-notes': { antigo: 'nota do alias' },
  'editorial-titles': {
    antigo: 'Título editorial',
    'antigo-direto': 'Título do alias',
    direto: 'Título direto',
    vivo: 'Título do vivo',
  },
  'editorial-descriptions': { antigo: 'descrição do alias' },
  'event-overrides': { antigo: { location: 'Local corrigido' } },
  // Ocultar não segue o alias: ids ocultos costumam ser duplicatas do evento bom.
  'hidden-event-ids': ['antigo'],
  'featured-event-ids': ['antigo'],
  'category-overrides': { antigo: 'DANCA' },
  'dance-style-overrides': { antigo: { styles: ['forro'], format: 'baile' } },
  'sponsored-campaigns': [
    { id: 'camp', sponsor: 'Patrocinador', eventIds: ['antigo-direto'], start: '2027-01-01', end: '2027-01-31' },
  ],
};

function createFixtureRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'curadoria-'));
  const write = (file, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  };

  for (const [name, data] of Object.entries(FIXTURES)) {
    write(`src/data/${name}.json`, JSON.stringify(data));
  }
  write('scripts/ingest/instagram-profiles.json', JSON.stringify({ profiles: [] }));
  write('src/data/allEvents.ts', fs.readFileSync(path.join(ROOT, 'src/data/allEvents.ts'), 'utf8'));
  return dir;
}

function pick(events) {
  return Object.fromEntries(
    events.map((event) => [
      event.id,
      {
        title: event.title,
        category: event.category,
        location: event.location,
        description: event.description,
        editorial: event.editorial ?? null,
        destaque: event.destaque ?? null,
        sponsorship: event.sponsorship ?? null,
        danceStyles: event.danceStyles ?? null,
      },
    ]),
  );
}

test('curadoria de um id absorvido vale no evento sobrevivente, na SPA e no build', async () => {
  const dir = createFixtureRoot();
  const server = await createServer({
    root: dir,
    configFile: false,
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const spa = pick((await server.ssrLoadModule('/src/data/allEvents.ts')).allEvents);
    const built = pick(buildEvents(dir));

    assert.deepEqual(built.novo, {
      title: 'Título editorial',
      category: 'DANCA',
      location: 'Local corrigido',
      description: 'descrição do alias',
      editorial: 'nota do alias',
      destaque: 'sim',
      sponsorship: null,
      danceStyles: ['forro'],
    });
    assert.equal(built.direto.title, 'Título direto');
    // Patrocínio segue o alias, como o destaque manual.
    assert.deepEqual(built.direto.sponsorship, {
      campaignId: 'camp',
      sponsor: 'Patrocinador',
      start: '2027-01-01',
      end: '2027-01-31',
    });
    assert.equal(built.direto.destaque, 'sim');
    assert.equal(built.herdeiro.title, 'Evento herdeiro');
    assert.deepEqual(spa, built);
  } finally {
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
