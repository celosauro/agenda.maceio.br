import fs from 'node:fs';
import path from 'node:path';

import { isOutsideMaceio } from './local-events.mjs';

export const CATEGORY_LABELS = {
  SHOW: 'Show',
  SAMBA: 'Samba',
  PAGODE: 'Pagode',
  FORRO: 'Forró',
  TEATRO: 'Teatro',
  FESTIVAL: 'Festival',
  STANDUP: 'Stand-up',
  EXPOSICAO: 'Exposição',
  CINEMA: 'Cinema',
  DANCA: 'Dança',
  BARZINHO: 'Barzinho',
  NATAL: 'Natal',
  GOSPEL: 'Gospel',
};

/**
 * Data de "hoje" no fuso de Maceió (UTC-3), no formato YYYY-MM-DD.
 * Evita que o build em UTC considere um evento desta noite como passado.
 */
export function todayISO(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Maceio',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const value = (type) => parts.find((part) => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}

/** Hora de corte da madrugada: a noite anterior vale até as 06:00. */
export const MADRUGADA_CUTOFF_HOUR = 6;

/** A partir deste horário o evento é considerado noturno. */
export const NIGHT_START_HOUR = 18;

/** Categorias que podem se estender pela madrugada (espelha src/utils/date.ts). */
export const MADRUGADA_CATEGORIES = new Set([
  'BARZINHO',
  'SHOW',
  'SAMBA',
  'PAGODE',
  'FORRO',
  'FESTIVAL',
  'DANCA',
]);

/** Hora atual (0-23) no fuso de Maceió. */
export function hourInMaceio(now = new Date()) {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/Maceio',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(now),
  );
}

/** Uma data é "madrugada" entre 00:00 e 05:59 em Maceió. */
export function isMadrugada(now = new Date()) {
  return hourInMaceio(now) < MADRUGADA_CUTOFF_HOUR;
}

/**
 * Eventos de barzinho, show e festival iniciados à noite (>= 18h) ou sem
 * horário definido continuam válidos na madrugada seguinte.
 */
export function hasMadrugadaExtension(event) {
  if (!MADRUGADA_CATEGORIES.has(event?.category)) return false;

  const startTime = String(event?.date || '').match(/T(\d{2}):/);
  if (!startTime) return true; // sem horário definido

  return Number(startTime[1]) >= NIGHT_START_HOUR;
}

function previousDayISO(dateISO) {
  const date = new Date(`${dateISO}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * Compara apenas a parte da data (YYYY-MM-DD), sem horário/fuso.
 *
 * Espelha `isPastEvent` de src/utils/date.ts: barzinhos, shows e festivais
 * noturnos (ou sem horário) da noite anterior continuam válidos até as 06:00
 * de Maceió. Aceita o evento completo (precisa da categoria) ou só a data.
 */
export function isUpcomingDate(event, today = todayISO(), now = new Date()) {
  const value = typeof event === 'string' ? event : event?.date;
  const datePart = String(value || '').slice(0, 10);

  if (datePart >= today) return true;
  if (!isMadrugada(now) || !hasMadrugadaExtension(event)) return false;

  return datePart === previousDayISO(today);
}

function readJson(root, relativePath) {
  return JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
}

export function normalizeDate(date, time) {
  if (!date) return date;
  if (/T\d{2}:\d{2}/.test(date)) return date;
  if (time && /^\d{2}:\d{2}/.test(time)) return `${date}T${time.slice(0, 5)}:00`;
  return date;
}

export function normalizeKey(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function parseLocalDate(value) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T00:00:00`);
  return new Date(value);
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

export function generateEventSlug(date, title) {
  const eventDate = parseLocalDate(date);
  const day = String(eventDate.getDate()).padStart(2, '0');
  const month = String(eventDate.getMonth() + 1).padStart(2, '0');
  const year = eventDate.getFullYear();
  return `${day}-${month}-${year}-${slugify(title)}`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(value) {
  return escapeHtml(value);
}

export function truncate(text, max = 160) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

export function clampText(text, max = 80) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
}

export function formatDate(value) {
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parseLocalDate(value));
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatCardDate(value) {
  const date = parseLocalDate(value);
  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(date);
  const day = String(date.getDate()).padStart(2, '0');
  const month = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
    .format(date)
    .replace(/\.$/, '')
    .toUpperCase();
  const monthLong = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(date);

  return { weekday, day, month, monthLong };
}

export function eventTime(event) {
  return event.time || event.date.match(/T(\d{2}:\d{2})/)?.[1] || null;
}

/**
 * Título/description de evento para `<title>` e metatags.
 *
 * Espelhado em `src/utils/eventMeta.ts`; o teste de paridade
 * (scripts/tests/parity/test-events-parity.mjs) garante que SPA e HTML estático gerem
 * exatamente o mesmo texto. As datas são formatadas em UTC para não depender do
 * fuso da máquina de build.
 */
const META_DAY_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

const META_FULL_DATE_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const META_DATE_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Limite prático do título; acima disso o Google trunca na SERP. */
export const EVENT_META_TITLE_MAX = 78;

/** Limite da description (mesmo valor de truncate). */
export const EVENT_META_DESCRIPTION_MAX = 160;

function metaDate(value) {
  const [year, month, day] = String(value || '')
    .slice(0, 10)
    .split('-')
    .map(Number);
  return new Date(Date.UTC(year, (month || 1) - 1, day || 1));
}

/** "19 de dezembro" — usado no title do evento. */
export function formatMetaDay(value) {
  return META_DAY_FORMATTER.format(metaDate(value));
}

/** "sábado, 19 de dezembro de 2026" — usado na description. */
export function formatMetaFullDate(value) {
  return META_FULL_DATE_FORMATTER.format(metaDate(value));
}

/** "15 de dezembro de 2026" — usado em "Atualizado em". */
export function formatMetaDate(value) {
  return META_DATE_FORMATTER.format(metaDate(value));
}

/** Evita "… em Maceió" duplicado quando o título já cita a cidade. */
function withCity(title) {
  const clean = String(title || '').replace(/\s+/g, ' ').trim();
  return /macei[oó]/i.test(clean) ? clean : `${clean} em Maceió`;
}

export function buildEventMetaTitle(event) {
  const base = withCity(event.title);
  // A data fica sempre no título: dois eventos de mesmo nome em dias
  // diferentes precisam de titles distintos.
  const suffix = ` — ${formatMetaDay(event.date)} | Agenda Maceió`;
  const budget = EVENT_META_TITLE_MAX - suffix.length;
  return `${clampMetaTitle(base, budget)}${suffix}`;
}

/**
 * Corta o nome do evento sem deixar preposição solta antes da reticência
 * ("… Peças em…" vira "… Peças…").
 */
function clampMetaTitle(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean
    .slice(0, max - 1)
    .replace(/\s+\S*$/, '')
    .replace(/\s+(a|as|o|os|de|da|das|do|dos|em|na|nas|no|nos|com|e|para|por)$/i, '')}…`;
}

export function buildEventMetaDescription(event, venueName = null) {
  const summary = String(event.editorial || event.description || '')
    .replace(/\s+/g, ' ')
    .trim();
  const time = eventTime(event);
  const lead = `${withCity(event.title)}, ${formatMetaFullDate(event.date)}${
    time ? `, às ${time}` : ''
  }${venueName ? ` — ${String(venueName).replace(/\s+/g, ' ').trim()}` : ''}.`;

  if (!summary) return truncate(lead, EVENT_META_DESCRIPTION_MAX);
  return truncate(`${lead} ${summary}`, EVENT_META_DESCRIPTION_MAX);
}

export function priceLabel(event) {
  if (event.priceNote) return event.priceNote;
  // Preço ausente não significa gratuito: a maioria dos eventos do Instagram
  // informa "Consulte". Só R$ 0 é gratuito de fato.
  if (event.price === null || event.price === undefined) return 'Consulte';
  if (event.price === 0) return 'Gratuito';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    event.price,
  );
}

/**
 * Carrega os eventos do Instagram, remove eventos ocultos e de outras cidades,
 * aplica a curadoria editorial (notas e títulos), remove duplicatas e ordena
 * por data. O `root` permite reutilizar a função em scripts e testes.
 *
 * Importante: mantenha esta normalização/dedupe/filtro de cidade em sincronia
 * com src/data/allEvents.ts (mesmas regras de data, chave, ocultação e
 * ordenação).
 */
export function buildEvents(root = process.cwd()) {
  const instagram = readJson(root, 'src/data/instagram-events.json');
  const editorial = readJson(root, 'src/data/editorial-notes.json');
  const editorialTitles = readJson(root, 'src/data/editorial-titles.json');
  const editorialDescriptions = readJson(root, 'src/data/editorial-descriptions.json');
  const eventOverrides = readJson(root, 'src/data/event-overrides.json');
  const hiddenEventIds = new Set(readJson(root, 'src/data/hidden-event-ids.json'));
  const featuredEventIds = new Set(readJson(root, 'src/data/featured-event-ids.json'));
  const sponsorshipByEventId = new Map();
  for (const campaign of readJson(root, 'src/data/sponsored-campaigns.json')) {
    for (const eventId of campaign.eventIds) {
      if (!sponsorshipByEventId.has(eventId)) {
        sponsorshipByEventId.set(eventId, {
          campaignId: campaign.id,
          sponsor: campaign.sponsor,
          start: campaign.start,
          end: campaign.end,
        });
      }
    }
  }
  const categoryOverrides = readJson(root, 'src/data/category-overrides.json');
  const danceOverrides = readJson(root, 'src/data/dance-style-overrides.json');

  const liveIds = new Set(instagram.map((event) => event.id));

  // Curadoria pelo id atual ou, na falta dele, por um id que o dedupe da coleta
  // absorveu (`mergedIds`). Um id que voltou a existir não empresta curadoria.
  const curationId = (event, has) =>
    [event.id, ...(event.mergedIds ?? []).filter((id) => !liveIds.has(id))].find(has);
  const curated = (map, event) => map[curationId(event, (id) => Object.hasOwn(map, id))];

  const merged = [];
  const seen = new Set();

  for (const raw of instagram) {
    if (hiddenEventIds.has(raw.id)) continue;

    // Correções de curadoria (local/endereço/data/hora/ingresso) entram antes
    // da normalização e do dedupe, como em src/data/allEvents.ts.
    const override = curated(eventOverrides, raw);
    const base = override ? { ...raw, ...override } : raw;

    const category = curated(categoryOverrides, raw) || base.category;
    const dance = curated(danceOverrides, raw);
    const editorialDescription = curated(editorialDescriptions, raw);

    const event = {
      ...base,
      category,
      // Mesma regra de src/data/allEvents.ts: estilo/formato só em Dança.
      ...(category === 'DANCA'
        ? {
            danceStyles: dance?.styles ?? base.danceStyles ?? [],
            danceFormat: dance?.format ?? base.danceFormat ?? null,
          }
        : { danceStyles: undefined, danceFormat: undefined }),
      source: base.source || 'instagram',
      date: normalizeDate(base.date, base.time),
      time: base.time ?? (base.date.match(/T(\d{2}:\d{2})/)?.[1] ?? null),
      description: editorialDescription ?? base.description,
      descriptionEditorial: Boolean(editorialDescription),
      editorial: curated(editorial, raw) || base.editorial,
    };

    // Eventos de outra cidade não entram na agenda, mesmo quando o perfil usa
    // o endereço padrão "Maceió - AL" para posts sem endereço próprio.
    if (isOutsideMaceio(event)) continue;

    // A chave usa o título de origem; o override editorial entra depois.
    // Inclui o horário para preservar sessões distintas no mesmo dia.
    const key = `${String(event.date).slice(0, 16)}|${normalizeKey(event.title)}|${normalizeKey(event.location)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(event);
  }

  // Patrocínio (sponsored-campaigns.json) entra nos destaques, como em
  // src/data/allEvents.ts.
  const withEditorialFields = merged.map((event) => {
    const sponsorshipId = curationId(event, (id) => sponsorshipByEventId.has(id));
    const sponsorship = sponsorshipId ? sponsorshipByEventId.get(sponsorshipId) : undefined;
    return {
      ...event,
      title: curated(editorialTitles, event) ?? event.title,
      destaque:
        sponsorship || curationId(event, (id) => featuredEventIds.has(id)) ? 'sim' : event.destaque,
      ...(sponsorship ? { sponsorship } : {}),
    };
  });

  withEditorialFields.sort((a, b) => {
    const dateA = new Date(a.date).getTime();
    const dateB = new Date(b.date).getTime();
    if (dateA !== dateB) return dateA - dateB;
    return a.title.localeCompare(b.title, 'pt-BR');
  });

  return withEditorialFields;
}
