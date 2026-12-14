import type { Event } from '../types/event';
import { isPastEvent } from '../utils/date';
import { slugify } from '../utils/slug';
import { buildVenues, resolveVenue, type Venue } from '../utils/venues';
import { allEvents } from './allEvents';

/**
 * Índice de locais com eventos futuros. Inclui locais com um único evento
 * (para a busca), mas só expõe `path` quando a página canônica é publicada.
 */
const upcoming = allEvents.filter((event) => !isPastEvent(event));

export const upcomingVenues: Venue[] = buildVenues(upcoming);

export const venueBySlug = new Map(upcomingVenues.map((venue) => [venue.slug, venue]));

/**
 * Aliases viram slugs alternativos (`/locais/rex-jazz-bar/`). O primeiro
 * alias que colide com um slug canônico não sobrescreve o canônico.
 */
export const venueByAliasSlug = new Map<string, Venue>();
for (const venue of upcomingVenues) {
  for (const alias of venue.aliases) {
    const aliasSlug = slugify(alias);
    if (!aliasSlug || aliasSlug === venue.slug) continue;
    if (venueBySlug.has(aliasSlug) || venueByAliasSlug.has(aliasSlug)) continue;
    venueByAliasSlug.set(aliasSlug, venue);
  }
}

const pagePathByVenueSlug = new Map(
  upcomingVenues
    .filter((venue) => venue.hasPage && venue.path)
    .map((venue) => [venue.slug, venue.path as string]),
);

/** Resolve um local pelo slug canônico ou por um alias conhecido. */
export function getVenueBySlug(slug: string | undefined): Venue | undefined {
  if (!slug) return undefined;
  return venueBySlug.get(slug) ?? venueByAliasSlug.get(slug);
}

/**
 * Slug do local canônico de um evento, sem depender da página estar publicada.
 */
export function venueSlugForEvent(event: Event): string | null {
  return resolveVenue(event)?.slug ?? null;
}

/**
 * Nome canônico do local para exibição. Corrige variações como
 * "Rex Jazz Bar novasraizes_" e textos de endereço que viraram `location`.
 */
export function venueNameForEvent(event: Event): string {
  return resolveVenue(event)?.name ?? event.location;
}

/**
 * Caminho da página do local para um evento, quando ela foi publicada.
 * Usa a mesma identidade canônica do agrupamento e do HTML estático.
 */
export function venuePathForEvent(event: Event): string | null {
  const identity = resolveVenue(event);
  if (!identity) return null;
  return pagePathByVenueSlug.get(identity.slug) ?? null;
}
