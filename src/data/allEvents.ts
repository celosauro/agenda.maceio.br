import type { DanceFormat, Event, Sponsorship } from '../types/event';
import instagramEvents from './instagram-events.json';
import editorialNotes from './editorial-notes.json';
import editorialTitles from './editorial-titles.json';
import editorialDescriptions from './editorial-descriptions.json';
import eventOverrides from './event-overrides.json';
import hiddenEventIds from './hidden-event-ids.json';
import featuredEventIds from './featured-event-ids.json';
import sponsoredCampaigns from './sponsored-campaigns.json';
import categoryOverrides from './category-overrides.json';
import danceStyleOverrides from './dance-style-overrides.json';
import instagramProfiles from '../../scripts/ingest/instagram-profiles.json';

// Atenção: scripts/lib/events.mjs replica esta normalização, o filtro de
// cidade e o dedupe para as páginas estáticas e para os cards de
// compartilhamento. Mantenha em sincronia.
const EDITORIAL_NOTES = editorialNotes as Record<string, string>;
const EDITORIAL_TITLES = editorialTitles as Record<string, string>;
const EDITORIAL_DESCRIPTIONS = editorialDescriptions as Record<string, string>;
const HIDDEN_EVENT_IDS = new Set(hiddenEventIds as string[]);
const FEATURED_EVENT_IDS = new Set(featuredEventIds as string[]);

// Patrocínios (src/data/sponsored-campaigns.json): cada id de evento listado
// numa campanha ganha `sponsorship` e entra nos destaques. O selo
// "Patrocinado" e os eventos de promoção do GA4 dependem deste campo.
interface SponsoredCampaign {
  id: string;
  sponsor: string;
  eventIds: string[];
  start: string;
  end: string;
}

const SPONSORSHIP_BY_EVENT_ID = new Map<string, Sponsorship>();
for (const campaign of sponsoredCampaigns as SponsoredCampaign[]) {
  for (const eventId of campaign.eventIds) {
    if (!SPONSORSHIP_BY_EVENT_ID.has(eventId)) {
      SPONSORSHIP_BY_EVENT_ID.set(eventId, {
        campaignId: campaign.id,
        sponsor: campaign.sponsor,
        start: campaign.start,
        end: campaign.end,
      });
    }
  }
}

// Curadoria manual vence a classificação automática. Chaves são `event.id`.
const CATEGORY_OVERRIDES = categoryOverrides as Record<string, Event['category']>;

interface DanceOverride {
  styles?: string[];
  format?: DanceFormat | null;
}

const DANCE_OVERRIDES = danceStyleOverrides as Record<string, DanceOverride>;

/**
 * Correções pontuais de dados extraídos (local/endereço/data/hora/link de
 * ingresso/preço). Aplicadas antes da normalização de data e do dedupe, nos dois
 * lados (SPA e estático). Chaves são `event.id`.
 */
interface EventOverride {
  location?: string;
  address?: string;
  date?: string;
  time?: string | null;
  ticketUrl?: string | null;
  price?: number | null;
  priceNote?: string | null;
}

const EVENT_OVERRIDES = eventOverrides as Record<string, EventOverride>;

// Nome de exibição usado na busca textual. O JSON de perfis é atualizado pelo
// workflow de sincronização; o handle continua sendo o fallback.
const PROFILE_NAMES = new Map<string, string>();
for (const profile of (
  instagramProfiles as { profiles?: Array<{ username?: string; name?: string }> }
).profiles ?? []) {
  if (profile.username && profile.name) {
    PROFILE_NAMES.set(profile.username, profile.name);
  }
}

function normalizeDate(date: string, time?: string | null): string {
  if (!date) return date;

  // Já tem horário embutido.
  if (/T\d{2}:\d{2}/.test(date)) return date;

  // Data pura + campo time separado.
  if (time && /^\d{2}:\d{2}/.test(time)) {
    return `${date}T${time.slice(0, 5)}:00`;
  }

  return date;
}

const LIVE_IDS = new Set((instagramEvents as Event[]).map((event) => event.id));

// Curadoria pelo id atual ou, na falta dele, por um id que o dedupe da coleta
// absorveu (`mergedIds`). Um id que voltou a existir não empresta curadoria.
// `hidden-event-ids` não usa isto: ids ocultos costumam ser duplicatas.
function curationId(event: Event, has: (id: string) => boolean): string | undefined {
  return [event.id, ...(event.mergedIds ?? []).filter((id) => !LIVE_IDS.has(id))].find(has);
}

function curated<T>(map: Record<string, T>, event: Event): T | undefined {
  const id = curationId(event, (candidate) => Object.hasOwn(map, candidate));
  return id === undefined ? undefined : map[id];
}

function normalizeEvent(event: Event, source: Event['source']): Event {
  // Correções de curadoria entram antes de tudo: data/hora corrigidas mudam
  // a normalização e o dedupe; local corrigido muda o filtro de cidade.
  const override = curated(EVENT_OVERRIDES, event);
  const base = override ? { ...event, ...override } : event;
  const timeFromDate = base.date.match(/T(\d{2}:\d{2})/)?.[1] ?? null;
  const category = curated(CATEGORY_OVERRIDES, event) ?? base.category;
  const dance = curated(DANCE_OVERRIDES, event);
  const editorialDescription = curated(EDITORIAL_DESCRIPTIONS, event);

  return {
    ...base,
    category,
    // Só eventos de dança carregam estilo/formato; o estilo nunca é herdado
    // do perfil nem aplicado a outras categorias.
    ...(category === 'DANCA'
      ? {
          danceStyles: dance?.styles ?? base.danceStyles ?? [],
          danceFormat: dance?.format ?? base.danceFormat ?? null,
        }
      : { danceStyles: undefined, danceFormat: undefined }),
    date: normalizeDate(base.date, base.time),
    time: base.time ?? timeFromDate,
    source: base.source ?? source,
    sourceName:
      base.sourceName ??
      (base.sourceUsername ? PROFILE_NAMES.get(base.sourceUsername) : undefined),
    description: editorialDescription ?? base.description,
    descriptionEditorial: Boolean(editorialDescription),
    editorial: curated(EDITORIAL_NOTES, event) ?? base.editorial,
  };
}

function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Cidades que não pertencem à agenda de Maceió. Espelha
// scripts/lib/local-events.mjs; mantenha a lista e a heurística em sincronia.
const NON_LOCAL_CITIES = [
  'garanhuns',
  'arapiraca',
  'recife',
  'caruaru',
  'petrolina',
  'salvador',
  'fortaleza',
  'joao pessoa',
  'sao paulo',
  'rio de janeiro',
  'belo horizonte',
  'brasilia',
  'porto de galinhas',
  'curitiba',
  // Distrito de Penedo (AL): posts de visitas culturais não são eventos aqui.
  'ilha do ferro',
];

const NON_LOCAL_KEYS = NON_LOCAL_CITIES.map((city) => normalizeKey(city));

// Linhas de legenda que costumam trazer o endereço do evento. Usadas apenas
// como trava de segurança dos posts curados; menções a convidados não contam.
const DESCRIPTION_ADDRESS_RE =
  /(?:📍|endere[cç]o|localiza[cç][aã]o|local\s*:|address\s*:)/i;

function descriptionAddressHaystack(event: Event): string {
  return normalizeKey(
    String(event.description || '')
      .split(/\r?\n/)
      .filter((line) => DESCRIPTION_ADDRESS_RE.test(line))
      .join(' '),
  );
}

/**
 * Detecta eventos claramente de outra cidade pelo título/local/endereço.
 * Não usa a descrição: ela costuma citar a cidade de origem das atrações.
 *
 * Posts curados da aba `Posts` chegam com `cityOverride: true`: a curadoria já
 * confirmou que o evento é em Maceió. Espelha scripts/lib/local-events.mjs,
 * inclusive a trava de endereço na legenda.
 */
function isOutsideMaceio(event: Event): boolean {
  if (event.cityOverride === true) {
    const addressText = descriptionAddressHaystack(event);
    if (!addressText) return false;

    const addressHaystack = ` ${addressText} `;
    return NON_LOCAL_KEYS.some(
      (city) => city && addressHaystack.includes(` ${city} `),
    );
  }

  const haystack = ` ${normalizeKey(
    `${event.title} ${event.location} ${event.address}`,
  )} `;

  return NON_LOCAL_KEYS.some((city) => city && haystack.includes(` ${city} `));
}

function dedupeKey(event: Event): string {
  // Inclui o horário quando existir: duas sessões no mesmo dia (9h e 14h) são
  // eventos distintos.
  const date = event.date.slice(0, 16);
  return `${date}|${normalizeKey(event.title)}|${normalizeKey(event.location)}`;
}

const instagram = (instagramEvents as Event[]).map((event) => normalizeEvent(event, 'instagram'));

const merged: Event[] = [];
const seen = new Set<string>();

for (const event of instagram) {
  if (HIDDEN_EVENT_IDS.has(event.id)) continue;
  if (isOutsideMaceio(event)) continue;

  const key = dedupeKey(event);
  if (seen.has(key)) continue;

  seen.add(key);
  merged.push(event);
}

// Títulos editados manualmente vencem o texto extraído do Instagram. Aplicamos
// depois do dedupe para não alterar a chave usada no agrupamento. A lista manual
// de destaques complementa os eventos que a coleta já marca no JSON gerado.
const withEditorialFields = merged.map((event) => {
  const sponsorshipId = curationId(event, (id) => SPONSORSHIP_BY_EVENT_ID.has(id));
  const sponsorship = sponsorshipId ? SPONSORSHIP_BY_EVENT_ID.get(sponsorshipId) : undefined;
  return {
    ...event,
    title: curated(EDITORIAL_TITLES, event) ?? event.title,
    destaque:
      sponsorship || curationId(event, (id) => FEATURED_EVENT_IDS.has(id)) ? 'sim' : event.destaque,
    ...(sponsorship ? { sponsorship } : {}),
  } satisfies Event;
});

withEditorialFields.sort((a, b) => {
  const dateA = new Date(a.date).getTime();
  const dateB = new Date(b.date).getTime();
  if (dateA !== dateB) return dateA - dateB;
  return a.title.localeCompare(b.title, 'pt-BR');
});

export const allEvents: Event[] = withEditorialFields;
