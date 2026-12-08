import type { Event } from '../types/event';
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
