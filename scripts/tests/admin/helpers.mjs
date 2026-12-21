import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const FIXED_NOW = new Date('2027-01-05T15:00:00Z'); // 12:00 em America/Maceio

export const BASE_EVENTS = [
  {
    id: 'ev-1',
    title: 'Evento Um',
    category: 'SHOW',
    date: '2027-01-10T20:00:00',
    time: '20:00',
    description: 'Descrição original do evento um.',
    location: 'Local Original',
    address: 'Rua A, Maceió - AL',
    price: null,
    priceNote: null,
    ticketUrl: 'https://ingresso.example/ev1',
    destaque: 'nao',
    source: 'instagram',
    sourceType: 'post',
    sourceUsername: 'perfil_um',
    sourceUrl: 'https://www.instagram.com/p/um/',
    thumbnail: '/images/instagram/ev1.jpg',
  },
  {
    id: 'ev-2',
    title: 'Evento Dois',
    category: 'TEATRO',
    date: '2027-01-11',
    time: null,
    description: 'Outra descrição.',
    location: 'Teatro Dois',
    address: 'Rua B, Maceió - AL',
    price: 20,
    priceNote: null,
    ticketUrl: null,
    destaque: 'nao',
    source: 'instagram',
    sourceType: 'post',
    sourceUsername: 'perfil_dois',
    sourceUrl: 'https://www.instagram.com/p/dois/',
    thumbnail: '/images/instagram/ev2.jpg',
  },
  {
    id: 'ev-3',
    title: 'Show em Recife',
    category: 'SHOW',
    date: '2027-01-12T21:00:00',
    time: '21:00',
    description: 'Evento de outra cidade.',
    location: 'Recife',
    address: 'Recife - PE',
    price: null,
    priceNote: null,
    ticketUrl: null,
    destaque: 'nao',
    source: 'instagram',
    sourceType: 'post',
    sourceUsername: 'perfil_tres',
    sourceUrl: 'https://www.instagram.com/p/tres/',
  },
  {
    id: 'ev-4',
    title: 'Evento Um',
    category: 'SHOW',
    date: '2027-01-10T20:00:00',
    time: '20:00',
    description: 'Duplicado do evento um.',
    location: 'Local Original',
    address: 'Rua A, Maceió - AL',
    price: null,
    priceNote: null,
    ticketUrl: 'https://ingresso.example/ev1',
    destaque: 'nao',
    source: 'instagram',
    sourceType: 'post',
    sourceUsername: 'perfil_um',
    sourceUrl: 'https://www.instagram.com/p/um-dup/',
  },
];

const JSON_FILES = {
  'src/data/editorial-titles.json': {},
  'src/data/editorial-descriptions.json': {},
  'src/data/editorial-notes.json': {},
  'src/data/event-overrides.json': {},
  'src/data/hidden-event-ids.json': [],
  'src/data/featured-event-ids.json': [],
  'src/data/category-overrides.json': {},
  'src/data/dance-style-overrides.json': {},
  'src/data/sponsored-campaigns.json': [],
  'src/data/dance-styles.json': {
    families: [{ key: 'SALAO', label: 'Dança de salão' }],
    styles: [
      { key: 'FORRO', label: 'Forró', family: 'SALAO' },
      { key: 'BACHATA', label: 'Bachata', family: 'SALAO' },
    ],
  },
};

export function createFixture(overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agenda-admin-test-'));
  fs.mkdirSync(path.join(root, 'src', 'data'), { recursive: true });

  const events = overrides.events ?? BASE_EVENTS;
  fs.writeFileSync(
    path.join(root, 'src/data/instagram-events.json'),
    `${JSON.stringify(events, null, 2)}\n`,
  );

  for (const [relativePath, fallback] of Object.entries(JSON_FILES)) {
    const value = Object.hasOwn(overrides, relativePath) ? overrides[relativePath] : fallback;
    fs.writeFileSync(path.join(root, relativePath), `${JSON.stringify(value, null, 2)}\n`);
  }

  return {
    root,
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
    },
    readData(relativePath) {
      return JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
    },
  };
}

export function readFixtureFile(root, relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

export function desiredEvent(overrides = {}) {
  return {
    location: 'Local Original',
    address: 'Rua A, Maceió - AL',
    date: '2027-01-10',
    time: '20:00',
    ticketUrl: 'https://ingresso.example/ev1',
    title: 'Evento Um',
    description: 'Descrição original do evento um.',
    note: '',
    categoryOverride: null,
    dance: null,
    featured: false,
    hidden: false,
    ...overrides,
  };
}

export function desiredEventTwo(overrides = {}) {
  return {
    location: 'Teatro Dois',
    address: 'Rua B, Maceió - AL',
    date: '2027-01-11',
    time: null,
    ticketUrl: null,
    title: 'Evento Dois',
    description: 'Outra descrição.',
    note: '',
    categoryOverride: null,
    dance: null,
    featured: false,
    hidden: false,
    ...overrides,
  };
}

/** Campanha válida no FIXED_NOW (2027-01-05). */
export function campaign(overrides = {}) {
  return {
    id: 'marca-2027-01',
    sponsor: 'Marca Local',
    eventIds: ['ev-1'],
    start: '2027-01-01',
    end: '2027-01-31',
    placements: ['destaque', 'story'],
    instagramMediaIds: [],
    ...overrides,
  };
}
