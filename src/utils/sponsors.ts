import type { Event } from '../types/event';
import type {
  EventSponsor,
  PresenterCredit,
  Sponsor,
  SponsorsData,
} from '../types/sponsor';

/**
 * Regras de patrocínio local compartilhadas pela SPA e pelo build estático.
 *
 * Este arquivo é espelhado em `scripts/lib/sponsors.mjs`; o teste de paridade
 * garante que os dois lados enriqueçam os eventos exatamente da mesma forma.
 * Tudo aqui usa America/Maceio para "hoje", vigência e regra de madrugada.
 */

export const SPONSOR_LIMITS = {
  featured: 1,
  badge: 2,
  presenter: 1,
} as const;

const MACEIO_TIME_ZONE = 'America/Maceio';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MADRUGADA_CUTOFF_HOUR = 6;
const NIGHT_START_HOUR = 18;
const MADRUGADA_CATEGORIES = new Set([
  'BARZINHO',
  'SHOW',
  'SAMBA',
  'PAGODE',
  'FORRO',
  'FESTIVAL',
  'DANCA',
]);

export interface SponsorResolution {
  events: Event[];
  presenter: PresenterCredit | null;
  warnings: string[];
  featuredEventId: string | null;
  badgeEventIds: string[];
}

/** Data de hoje (YYYY-MM-DD) no fuso de Maceió, independente do build/browser. */
export function todayInMaceio(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MACEIO_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}

/** Hora atual (0-23) no fuso de Maceió. */
export function hourInMaceio(now: Date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: MACEIO_TIME_ZONE,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(now),
  );
}

function previousDayISO(dateISO: string): string {
  const date = new Date(`${dateISO}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function hasMadrugadaExtension(event: { date?: string; category?: string }): boolean {
  if (!event?.category || !MADRUGADA_CATEGORIES.has(event.category)) return false;
  const startTime = String(event.date || '').match(/T(\d{2}):/);
  if (!startTime) return true;
  return Number(startTime[1]) >= NIGHT_START_HOUR;
}

/**
 * Evento ainda vigente em America/Maceio, com a mesma regra de madrugada do
 * restante da agenda (eventos noturnos de ontem valem até 06:00).
 */
export function isEventUpcomingForSponsor(
  event: { date?: string; category?: string },
  now: Date = new Date(),
): boolean {
  const today = todayInMaceio(now);
  const datePart = String(event?.date || '').slice(0, 10);
  if (!DATE_RE.test(datePart)) return false;
  if (datePart >= today) return true;
  if (hourInMaceio(now) >= MADRUGADA_CUTOFF_HOUR) return false;
  if (!hasMadrugadaExtension(event)) return false;
  return datePart === previousDayISO(today);
}

function windowIsActive(
  item: { activeFrom?: string; activeUntil?: string },
  today: string,
): boolean {
  const from = item?.activeFrom?.trim();
  const until = item?.activeUntil?.trim();
  if (from && (!DATE_RE.test(from) || today < from)) return false;
  if (until && (!DATE_RE.test(until) || today > until)) return false;
  return true;
}

function validateWindow(
  label: string,
  item: { activeFrom?: string; activeUntil?: string },
  warnings: string[],
): void {
  for (const [field, value] of [
    ['activeFrom', item?.activeFrom],
    ['activeUntil', item?.activeUntil],
  ] as const) {
    if (value !== undefined && value !== null && !DATE_RE.test(String(value).trim())) {
      warnings.push(`${label}: ${field} inválido (${String(value)}); patrocínio inativo.`);
    }
  }
}

/**
 * URL de destino com UTMs de patrocínio. Retorna `null` para URL ausente,
 * relativa ou fora de http/https (evita link patrocinado inválido).
 */
export function buildSponsorUrl(
  rawUrl: string,
  content?: string,
  campaign = 'evento',
): string | null {
  const value = String(rawUrl || '').trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    url.searchParams.set('utm_source', 'agenda.maceio.br');
    url.searchParams.set('utm_medium', 'patrocinio');
    url.searchParams.set('utm_campaign', campaign);
    if (content) url.searchParams.set('utm_content', content);
    return url.toString();
  } catch {
    return null;
  }
}

function decorateEvent(event: Event, sponsor: EventSponsor | undefined): Event {
  const copy: Event = { ...event };
  delete copy.sponsor;
  if (sponsor) copy.sponsor = sponsor;
  return copy;
}

/**
 * Resolve patrocinadores e colocações ativos para os eventos informados.
 *
 * - Patrocínio órfão (patrocinador ou evento inexistente), URL inválida ou
 *   excesso de teto gera aviso e é ignorado.
 * - Evento passado expira a vitrine/selo automaticamente.
 * - O teto é 1 vitrine + 2 selos + 1 apresentador.
 */
export function resolveSponsorState(
  events: Event[],
  data: SponsorsData | null | undefined,
  now: Date = new Date(),
): SponsorResolution {
  const warnings: string[] = [];
  const today = todayInMaceio(now);
  const sponsors = Array.isArray(data?.sponsors) ? data.sponsors : [];
  const placements = Array.isArray(data?.placements) ? data.placements : [];

  const sponsorById = new Map<string, Sponsor>();
  for (const sponsor of sponsors) {
    const label = `Patrocinador ${sponsor?.id ?? '?'}`;
    validateWindow(label, sponsor, warnings);
    if (!sponsor || typeof sponsor.id !== 'string' || !sponsor.id.trim()) {
      warnings.push('Patrocínio ignorado: patrocinador sem id.');
      continue;
    }
    if (sponsorById.has(sponsor.id)) {
      warnings.push(`Patrocinador duplicado ignorado: ${sponsor.id}.`);
      continue;
    }
    if (typeof sponsor.name !== 'string' || !sponsor.name.trim()) {
      warnings.push(`${label} sem nome; ignorado.`);
      continue;
    }
    if (!buildSponsorUrl(sponsor.url)) {
      warnings.push(`${label} com URL inválida (${String(sponsor.url)}); ignorado.`);
      continue;
    }
    sponsorById.set(sponsor.id, sponsor);
  }

  const eventById = new Map(events.map((event) => [event.id, event]));
  const assigned = new Map<string, EventSponsor>();
  const counts = { featured: 0, badge: 0, presenter: 0 };
  let presenter: PresenterCredit | null = null;

  for (const placement of placements) {
    const label = `Colocação ${placement?.id ?? '?'}`;
    validateWindow(label, placement, warnings);
    if (!placement || typeof placement.id !== 'string' || !placement.id.trim()) {
      warnings.push('Colocação de patrocínio sem id ignorada.');
      continue;
    }

    const sponsor = placement.sponsorId
      ? sponsorById.get(placement.sponsorId)
      : undefined;
    if (!sponsor) {
      warnings.push(
        `Patrocínio órfão: ${label} referencia patrocinador inexistente ${String(placement.sponsorId ?? '(vazio)')}.`,
      );
      continue;
    }

    if (!windowIsActive(sponsor, today) || !windowIsActive(placement, today)) {
      continue;
    }

    if (placement.type === 'presenter') {
      if (counts.presenter >= SPONSOR_LIMITS.presenter) {
        warnings.push(`Teto de apresentador excedido: ${label} ignorada.`);
        continue;
      }
      const url = buildSponsorUrl(sponsor.url, undefined, 'apresentador');
      if (!url) {
        warnings.push(`${label}: URL do patrocinador inválida; ignorada.`);
        continue;
      }
      counts.presenter += 1;
      presenter = { id: sponsor.id, name: sponsor.name.trim(), url };
      continue;
    }

    if (placement.type !== 'featured' && placement.type !== 'badge') {
      warnings.push(`${label} com tipo inválido (${String(placement.type)}); ignorada.`);
      continue;
    }

    const event = placement.eventId ? eventById.get(placement.eventId) : undefined;
    if (!event) {
      warnings.push(
        `Patrocínio órfão: ${label} referencia evento inexistente ${String(placement.eventId ?? '(vazio)')}.`,
      );
      continue;
    }

    // Patrocínio vinculado a evento expira junto com o evento.
    if (!isEventUpcomingForSponsor(event, now)) continue;

    const limit = SPONSOR_LIMITS[placement.type];
    if (counts[placement.type] >= limit) {
      warnings.push(
        `Teto de ${placement.type === 'featured' ? 'vitrine' : 'selo'} excedido: ${label} ignorada.`,
      );
      continue;
    }

    if (assigned.has(event.id)) {
      warnings.push(`Evento ${event.id} já tem patrocínio ativo; ${label} ignorada.`);
      continue;
    }

    const url = buildSponsorUrl(sponsor.url, event.id, 'evento');
    if (!url) {
      warnings.push(`${label}: URL do patrocinador inválida; ignorada.`);
      continue;
    }

    counts[placement.type] += 1;
    assigned.set(event.id, {
      id: sponsor.id,
      name: sponsor.name.trim(),
      url,
      placement: placement.type,
    });
  }

  const resolvedEvents = events.map((event) =>
    decorateEvent(event, assigned.get(event.id)),
  );

  return {
    events: resolvedEvents,
    presenter,
    warnings,
    featuredEventId:
      [...assigned.entries()].find(([, sponsor]) => sponsor.placement === 'featured')?.[0] ??
      null,
    badgeEventIds: [...assigned.entries()]
      .filter(([, sponsor]) => sponsor.placement === 'badge')
      .map(([eventId]) => eventId),
  };
}

/**
 * Move a vitrine patrocinada para a primeira posição sem alterar a ordem dos
 * demais eventos. Sem vitrine ativa devolve a lista na ordem original.
 */
export function orderEventsForDisplay(events: Event[]): Event[] {
  const index = events.findIndex((event) => event.sponsor?.placement === 'featured');
  if (index <= 0) return [...events];
  const featured = events[index];
  return [featured, ...events.slice(0, index), ...events.slice(index + 1)];
}
