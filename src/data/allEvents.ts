import type { DanceFormat, Event } from '../types/event';
import instagramEvents from './instagram-events.json';
import editorialNotes from './editorial-notes.json';
import editorialTitles from './editorial-titles.json';
import editorialDescriptions from './editorial-descriptions.json';
import eventOverrides from './event-overrides.json';
import hiddenEventIds from './hidden-event-ids.json';
import featuredEventIds from './featured-event-ids.json';
import categoryOverrides from './category-overrides.json';
import danceStyleOverrides from './dance-style-overrides.json';
import sponsorsData from './sponsors.json';
import instagramProfiles from '../../scripts/ingest/instagram-profiles.json';
import { resolveSponsorState } from '../utils/sponsors.ts';
import type { PresenterCredit, SponsorsData } from '../types/sponsor';

// Atenção: scripts/lib/events.mjs replica esta normalização, o filtro de
// cidade e o dedupe para as páginas estáticas e para os cards de
// compartilhamento. Mantenha em sincronia.
const EDITORIAL_NOTES = editorialNotes as Record<string, string>;
const EDITORIAL_TITLES = editorialTitles as Record<string, string>;
const EDITORIAL_DESCRIPTIONS = editorialDescriptions as Record<string, string>;
const HIDDEN_EVENT_IDS = new Set(hiddenEventIds as string[]);
const FEATURED_EVENT_IDS = new Set(featuredEventIds as string[]);

// Curadoria manual vence a classificação automática. Chaves são `event.id`.
const CATEGORY_OVERRIDES = categoryOverrides as Record<string, Event['category']>;

interface DanceOverride {
  styles?: string[];
  format?: DanceFormat | null;
}

const DANCE_OVERRIDES = danceStyleOverrides as Record<string, DanceOverride>;

/**
 * Correções pontuais de dados extraídos (local/endereço/data/hora/link de
 * ingresso). Aplicadas antes da normalização de data e do dedupe, nos dois
 * lados (SPA e estático). Chaves são `event.id`.
 */
interface EventOverride {
  location?: string;
  address?: string;
  date?: string;
  time?: string | null;
  ticketUrl?: string | null;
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

function normalizeEvent(event: Event, source: Event['source']): Event {
  // Correções de curadoria entram antes de tudo: data/hora corrigidas mudam
  // a normalização e o dedupe; local corrigido muda o filtro de cidade.
  const override = EVENT_OVERRIDES[event.id];
  const base = override ? { ...event, ...override } : event;
  const timeFromDate = base.date.match(/T(\d{2}:\d{2})/)?.[1] ?? null;
  const category = CATEGORY_OVERRIDES[event.id] ?? base.category;
  const dance = DANCE_OVERRIDES[event.id];
  const editorialDescription = EDITORIAL_DESCRIPTIONS[event.id];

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
    editorial: EDITORIAL_NOTES[event.id] ?? base.editorial,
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
const withEditorialFields = merged.map((event) => ({
  ...event,
  title: EDITORIAL_TITLES[event.id] ?? event.title,
  destaque: FEATURED_EVENT_IDS.has(event.id) ? 'sim' : event.destaque,
}));

withEditorialFields.sort((a, b) => {
  const dateA = new Date(a.date).getTime();
  const dateB = new Date(b.date).getTime();
  if (dateA !== dateB) return dateA - dateB;
  return a.title.localeCompare(b.title, 'pt-BR');
});

// O patrocínio entra depois de curadoria, ocultação, dedupe e ordenação:
// não mexe no carrossel editorial (`destaque`) nem na ordem original da lista.
const sponsorState = resolveSponsorState(
  withEditorialFields,
  sponsorsData as unknown as SponsorsData,
  new Date(),
);

export const allEvents: Event[] = sponsorState.events;

/** Crédito de apresentador ativo ("Oferecimento: X"), se houver. */
export const activePresenter: PresenterCredit | null = sponsorState.presenter;

/** Avisos de patrocínio (órfão, teto excedido, URL inválida) para testes/dev. */
export const sponsorWarnings: string[] = sponsorState.warnings;
