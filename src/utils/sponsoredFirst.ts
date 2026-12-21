import type { Event } from '../types/event';
import { todayInMaceio } from './contentPolicy.ts';

/**
 * Leva ao topo da listagem os eventos com campanha de patrocínio vigente
 * (`start` a `end`, extremos inclusos, em America/Maceio). A ordem relativa
 * dentro de cada grupo é preservada e nenhum evento é incluído ou removido:
 * um patrocinado que não passou nos filtros continua fora da lista.
 *
 * A home pré-renderizada usa o espelho em scripts/lib/sponsorship.mjs.
 */
export function sponsoredFirst(events: Event[], today: string = todayInMaceio()): Event[] {
  const isPinned = ({ sponsorship }: Event) =>
    sponsorship !== undefined && sponsorship.start <= today && today <= sponsorship.end;

  return [...events.filter(isPinned), ...events.filter((event) => !isPinned(event))];
}
