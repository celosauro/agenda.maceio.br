import type { Event } from '../types/event';
import type { Venue } from './venues.ts';
import { getDanceFamily, getDanceStyle } from './danceStyles.ts';

/**
 * Normaliza texto para busca: minúsculas, sem acentos, com pontuação
 * transformada em espaço e espaços colapsados. Assim "Forró", "forro",
 * "@perfil_" e "perfil" são equivalentes.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Verifica se o evento corresponde à busca textual.
 *
 * Pesquisa por título, local, endereço, descrição, texto editorial e perfil
 * do Instagram (`@username` e nome de exibição). A consulta é dividida em
 * termos e todos precisam aparecer no texto do evento, o que permite buscas
 * como "boteco cervejeiro" encontrarem "Boteco do Cervejeiro".
 */
export function eventMatchesSearch(event: Event, query: string): boolean {
  const terms = normalizeSearchText(query).split(' ').filter(Boolean);
  if (terms.length === 0) return true;

  const profile = [event.sourceUsername, event.sourceName]
    .filter((value): value is string => Boolean(value))
    .join(' ');

  // Estilos de dança entram na busca pelos rótulos: assim "forró" encontra o
  // evento mesmo que o título não cite o ritmo.
  const danceText = (event.danceStyles ?? [])
    .map((key) => {
      const style = getDanceStyle(key);
      if (!style) return '';
      return `${style.label} ${getDanceFamily(style.family)?.label ?? ''}`;
    })
    .join(' ');

  const haystack = normalizeSearchText(
    [
      event.title,
      event.location,
      event.address,
      event.description,
      event.editorial,
      profile,
      danceText,
    ]
      .filter((value): value is string => Boolean(value))
      .join(' '),
  );

  return terms.every((term) => haystack.includes(term));
}

/**
 * Verifica se o local corresponde à busca. Considera nome canônico, aliases,
 * handle do Instagram e endereço. Diferente da busca de eventos, a consulta
 * vazia não retorna todos os locais: ela só faz sentido com termos digitados.
 */
export function venueMatchesSearch(venue: Venue, query: string): boolean {
  const terms = normalizeSearchText(query).split(' ').filter(Boolean);
  if (terms.length === 0) return false;

  const haystack = normalizeSearchText(
    [venue.name, venue.instagram, ...venue.aliases, venue.address]
      .filter((value): value is string => Boolean(value))
      .join(' '),
  );

  return terms.every((term) => haystack.includes(term));
}

function venueSearchScore(venue: Venue, query: string): number {
  const normalizedQuery = normalizeSearchText(query);
  const name = normalizeSearchText(venue.name);
  const handle = normalizeSearchText(venue.instagram ?? '');
  const aliases = venue.aliases.map(normalizeSearchText);

  if (name === normalizedQuery) return 0;
  if (name.startsWith(normalizedQuery)) return 1;
  if (handle === normalizedQuery) return 2;
  if (aliases.some((alias) => alias === normalizedQuery)) return 2;
  if (name.includes(normalizedQuery)) return 3;
  if (aliases.some((alias) => alias.includes(normalizedQuery))) return 4;
  return 5;
}

/**
 * Resultados de locais para a busca. Limita a cinco para não competir com os
 * eventos; a ordenação prioriza igualdade de nome/handle e depois volume.
 */
export function searchVenues(venues: Venue[], query: string): Venue[] {
  if (!normalizeSearchText(query)) return [];

  return venues
    .filter((venue) => venueMatchesSearch(venue, query))
    .sort(
      (a, b) =>
        venueSearchScore(a, query) - venueSearchScore(b, query) ||
        b.eventCount - a.eventCount ||
        a.name.localeCompare(b.name, 'pt-BR'),
    )
    .slice(0, 5);
}
