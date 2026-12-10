import type { Event } from '../types/event';
import { getDanceStyle } from './danceStyles';

/**
 * Regra de publicação das páginas de estilo/família de dança: pelo menos dois
 * eventos futuros daquele recorte. A SPA usa a mesma regra do gerador estático
 * para nunca criar links para páginas que a build não gera.
 */
export const MIN_DANCE_PAGE_EVENTS = 2;

export interface PublishedDancePages {
  styleCounts: Map<string, number>;
  familyCounts: Map<string, number>;
  styleKeys: Set<string>;
  familyKeys: Set<string>;
}

/**
 * Conta estilos e famílias de dança nos eventos informados. O chamador deve
 * passar apenas eventos futuros, como já acontece nas páginas de coleção.
 */
export function getPublishedDancePages(events: readonly Event[]): PublishedDancePages {
  const styleCounts = new Map<string, number>();
  const familyCounts = new Map<string, number>();

  for (const event of events) {
    if (event.category !== 'DANCA') continue;

    const families = new Set<string>();

    for (const key of new Set(event.danceStyles ?? [])) {
      styleCounts.set(key, (styleCounts.get(key) ?? 0) + 1);
      const family = getDanceStyle(key)?.family;
      if (family) families.add(family);
    }

    for (const family of families) {
      familyCounts.set(family, (familyCounts.get(family) ?? 0) + 1);
    }
  }

  return {
    styleCounts,
    familyCounts,
    styleKeys: new Set(
      [...styleCounts.entries()]
        .filter(([, count]) => count >= MIN_DANCE_PAGE_EVENTS)
        .map(([key]) => key),
    ),
    familyKeys: new Set(
      [...familyCounts.entries()]
        .filter(([, count]) => count >= MIN_DANCE_PAGE_EVENTS)
        .map(([key]) => key),
    ),
  };
}
