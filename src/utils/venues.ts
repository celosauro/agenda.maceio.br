import type { Event } from '../types/event';
import { slugify } from './slug';
import venueAliasesData from '../data/venue-aliases.json';

/**
 * Locais que são apenas a cidade/estado não viram página de local nem link
 * de endereço. A chave é normalizada (sem acento, minúscula e com espaços).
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

export interface VenueAliasConfig {
  slug: string;
  name: string;
  instagram?: string;
  aliases?: string[];
}

export interface VenueIdentity {
  slug: string;
  name: string;
  instagram: string | null;
  aliases: string[];
}

export interface Venue extends VenueIdentity {
  address: string;
  events: Event[];
  eventCount: number;
  /** A página canônica só existe a partir do limiar de publicação. */
  hasPage: boolean;
  path: string | null;
}

interface CompiledVenueConfig {
  config: VenueAliasConfig;
  aliases: string[];
}

const CONFIGS = (venueAliasesData as { venues?: VenueAliasConfig[] }).venues ?? [];

/**
 * Normaliza nomes de locais para comparação. A pontuação vira espaço para
 * que "REX BAR", "Rex Jazz Bar" e "@rexjazzbar" sejam comparáveis.
 */
export function normalizeVenueKey(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const COMPILED_CONFIGS: CompiledVenueConfig[] = CONFIGS.map((config) => {
  const values = [config.name, ...(config.aliases ?? []), config.instagram ?? '']
    .filter((value): value is string => Boolean(value))
    .map(normalizeVenueKey)
    .filter(Boolean);

  return {
    config,
    aliases: [...new Set(values)],
  };
});

function identityFromConfig(config: VenueAliasConfig): VenueIdentity {
  return {
    slug: config.slug,
    name: config.name,
    instagram: config.instagram ?? null,
    aliases: [...new Set([config.name, ...(config.aliases ?? [])])],
  };
}

function matchConfigInText(text: string): VenueAliasConfig | null {
  const haystack = ` ${normalizeVenueKey(text)} `;
  let best: VenueAliasConfig | null = null;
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

function matchConfigByUsername(username: string): VenueAliasConfig | null {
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
export function resolveVenue(event: Event): VenueIdentity | null {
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

export function resolveVenueSlug(event: Event): string | null {
  return resolveVenue(event)?.slug ?? null;
}

interface BuildVenuesOptions {
  /** Quantidade mínima de eventos para o local entrar no índice. */
  minEvents?: number;
  /** Quantidade mínima de eventos para gerar/linkar a página canônica. */
  minEventsForPage?: number;
}

/**
 * Agrupa eventos por local canônico. A mesma regra é usada pela SPA e pelo
 * gerador estático; mantenha `scripts/lib/venues.mjs` em sincronia.
 */
export function buildVenues(events: Event[], options: BuildVenuesOptions = {}): Venue[] {
  const minEvents = options.minEvents ?? 1;
  const minEventsForPage = options.minEventsForPage ?? 2;
  const venues = new Map<string, Venue>();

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
        eventCount: 0,
        hasPage: false,
        path: null,
      });
    }

    const venue = venues.get(identity.slug)!;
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
