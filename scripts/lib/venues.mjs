import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { slugify } from './events.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Locais que são apenas cidade/estado não viram página de local. A chave é
 * normalizada (sem acento, minúscula e com espaços).
 */
export const CITY_ONLY_LOCATIONS = new Set([
  'maceio',
  'maceio al',
  'maceio alagoas',
  'maceio alagoas brasil',
  'maceio brasil',
  'maceio brazil',
  'alagoas',
  'brasil',
]);

const CONFIGS =
  JSON.parse(
    fs.readFileSync(path.join(ROOT, 'src/data/venue-aliases.json'), 'utf8'),
  ).venues ?? [];

/**
 * Normaliza nomes de locais para comparação. A pontuação vira espaço para
 * que "REX BAR", "Rex Jazz Bar" e "@rexjazzbar" sejam comparáveis.
 */
export function normalizeVenueKey(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const COMPILED_CONFIGS = CONFIGS.map((config) => {
  const values = [config.name, ...(config.aliases ?? []), config.instagram ?? '']
    .filter(Boolean)
    .map(normalizeVenueKey)
    .filter(Boolean);

  return {
    config,
    aliases: [...new Set(values)],
  };
});

function identityFromConfig(config) {
  return {
    slug: config.slug,
    name: config.name,
    instagram: config.instagram ?? null,
    aliases: [...new Set([config.name, ...(config.aliases ?? [])])],
  };
}

function matchConfigInText(text) {
  const haystack = ` ${normalizeVenueKey(text)} `;
  let best = null;
  let bestLength = 0;

  for (const entry of COMPILED_CONFIGS) {
    for (const alias of entry.aliases) {
      if (alias.length <= bestLength) continue;
      if (haystack.includes(` ${alias} `)) {
        best = entry.config;
        bestLength = alias.length;
      }
    }
  }

  return best;
}

function matchConfigByUsername(username) {
  const handle = normalizeVenueKey(username);
  if (!handle) return null;

  return (
    COMPILED_CONFIGS.find(
      ({ config, aliases }) =>
        normalizeVenueKey(config.instagram ?? '') === handle || aliases.includes(handle),
    )?.config ?? null
  );
}

/**
 * Resolve o local canônico de um evento. Primeiro tenta os aliases no nome do
 * local; se o local for apenas a cidade, usa o perfil de origem como fallback.
 * Sem alias conhecido, o próprio nome do local vira a identidade canônica.
 */
export function resolveVenue(event) {
  const name = String(event.location || '').trim();
  const locationKey = normalizeVenueKey(name);
  const usableLocation = Boolean(locationKey) && !CITY_ONLY_LOCATIONS.has(locationKey);

  if (usableLocation) {
    const config = matchConfigInText(name);
    if (config) return identityFromConfig(config);
  }

  if (!usableLocation) {
    const config = matchConfigByUsername(event.sourceUsername ?? '');
    return config ? identityFromConfig(config) : null;
  }

  const slug = slugify(name);
  if (!slug) return null;

  return {
    slug,
    name,
    instagram: null,
    aliases: [name],
  };
}

/**
 * Slug do local só quando o nome do local casa com uma entrada de
 * `venue-aliases.json`. Usado pelo dedupe da coleta: "REX BAR" e "Rex Jazz
 * Bar - Jaraguá" são o mesmo local. Locais desconhecidos retornam null, para
 * não afrouxar a comparação textual deles.
 */
export function canonicalVenueSlug(event) {
  const name = String(event?.location || '').trim();
  const key = normalizeVenueKey(name);
  if (!key || CITY_ONLY_LOCATIONS.has(key)) return null;

  return matchConfigInText(name)?.slug ?? null;
}

export function resolveVenueSlug(event) {
  return resolveVenue(event)?.slug ?? null;
}

/**
 * Agrupa eventos por local canônico. A mesma regra é usada pela SPA em
 * `src/utils/venues.ts`; mantenha os dois módulos em sincronia.
 */
export function buildVenues(events, options = {}) {
  const minEvents = options.minEvents ?? 1;
  const minEventsForPage = options.minEventsForPage ?? 2;
  const venues = new Map();

  for (const event of events) {
    const identity = resolveVenue(event);
    if (!identity) continue;

    const current = venues.get(identity.slug);
    if (current) {
      current.events.push(event);
    } else {
      venues.set(identity.slug, {
        ...identity,
        address: '',
        events: [event],
      });
    }

    const venue = venues.get(identity.slug);
    const address = String(event.address || '').trim();
    if (
      venue.address === '' &&
      address &&
      !CITY_ONLY_LOCATIONS.has(normalizeVenueKey(address))
    ) {
      venue.address = address;
    }
  }

  return [...venues.values()]
    .filter((venue) => venue.events.length >= minEvents)
    .map((venue) => {
      const eventCount = venue.events.length;
      const hasPage = eventCount >= minEventsForPage;

      return {
        ...venue,
        eventCount,
        hasPage,
        path: hasPage ? `/locais/${venue.slug}/` : null,
      };
    })
    .sort(
      (a, b) =>
        b.eventCount - a.eventCount || a.name.localeCompare(b.name, 'pt-BR'),
    );
}
