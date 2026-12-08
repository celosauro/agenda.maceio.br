import type { Event } from '../types/event';
import { isPastEvent, isThisWeekend, parseLocalDate } from './date.ts';

/**
 * Limite de slides do carrossel de destaques. Oito mantém a fileira de dots
 * rolável no mobile sem transformar o rail em uma lista longa — cada evento é
 * renderizado três vezes para o loop.
 */
export const WEEKEND_HIGHLIGHTS_LIMIT = 8;

function byProximity(a: Event, b: Event): number {
  const delta = parseLocalDate(a.date).getTime() - parseLocalDate(b.date).getTime();
  if (delta !== 0) return delta;
  return a.title.localeCompare(b.title, 'pt-BR');
}

/**
 * Destaques do próximo fim de semana.
 *
 * Regras:
 * - a data precisa estar na janela de sexta a domingo usada pelo filtro
 *   `?date=weekend` (`isThisWeekend`);
 * - eventos já encerrados ficam de fora (`isPastEvent`);
 * - se houver eventos com `destaque: "sim"` na janela (processamento da coleta
 *   em `src/data/instagram-events.json` ou curadoria manual em
 *   `src/data/featured-event-ids.json`), só eles entram;
 * - sem destaques para a janela, o carrossel mostra automaticamente os eventos
 *   do fim de semana mais próximos, para nunca ficar vazio;
 * - a ordem é a de proximidade real (data + hora), com o título como desempate.
 *
 * O `now` é injetável para testes; em produção usa o relógio do navegador,
 * como os demais filtros de data da SPA. A coleta aplica a mesma janela em
 * `scripts/lib/highlights.mjs`, usando explicitamente America/Maceio.
 */
export function selectWeekendHighlights(
  events: Event[],
  now: Date = new Date(),
  limit: number = WEEKEND_HIGHLIGHTS_LIMIT,
): Event[] {
  const weekend = events.filter(
    (event) => !isPastEvent(event, now) && isThisWeekend(event.date, now),
  );
  const curated = weekend.filter((event) => event.destaque === 'sim');

  return (curated.length > 0 ? curated : weekend).sort(byProximity).slice(0, limit);
}
