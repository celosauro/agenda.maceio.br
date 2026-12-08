/**
 * Seleção e diagramação do carrossel de Instagram do fim de semana.
 *
 * As regras de quem é destaque ficam em `scripts/lib/highlights.mjs` (commit
 * 8e01ad3): este módulo só distribui os destaques em slides e monta a legenda.
 * Tudo aqui é puro e testável, sem tocar em disco ou em serviços externos.
 */

import { clampText, eventTime, normalizeKey, parseLocalDate, todayISO } from './events.mjs';

export const CAROUSEL_WIDTH = 1080;
export const CAROUSEL_HEIGHT = 1350;

/** Limite atual do carrossel do Instagram. */
export const INSTAGRAM_MAX_SLIDES = 10;

/** Limite de legenda do Instagram. */
export const CAPTION_MAX_CHARS = 2200;

/**
 * Cidades que não pertencem à agenda de Maceió. A coleta pode trazer posts de
 * perfis vizinhos (ex.: Garanhuns, Arapiraca); o carrossel filtra pelo título,
 * local e endereço para não anunciar outra cidade. Ajuste aqui se necessário.
 */
export const NON_LOCAL_CITIES = [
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
];

const NON_LOCAL_KEYS = NON_LOCAL_CITIES.map((city) => normalizeKey(city));

const WEEKDAY = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });
const MONTH = new Intl.DateTimeFormat('pt-BR', { month: 'long' });

function capitalize(value) {
  const text = String(value || '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Parte YYYY-MM-DD, sem horário/fuso. */
export function datePart(value) {
  return String(value || '').slice(0, 10);
}

/**
 * Próxima sexta-feira no fuso de Maceió. Se hoje já for sexta, devolve hoje;
 * sábado e domingo apontam para a sexta da semana seguinte. É o valor padrão
 * do parâmetro `--date` do gerador.
 */
export function nextWeekendFriday(now = new Date()) {
  const today = todayISO(now);
  const day = new Date(`${today}T12:00:00Z`).getUTCDay();
  const offset = (5 - day + 7) % 7;
  const target = new Date(`${today}T12:00:00Z`);
  target.setUTCDate(target.getUTCDate() + offset);
  return target.toISOString().slice(0, 10);
}

/**
 * Detecta eventos claramente de outra cidade pelo título/local/endereço.
 * Usa palavras inteiras para não confundir "Natal" (data) com a cidade.
 */
export function isOutsideMaceio(event, cities = NON_LOCAL_CITIES) {
  const haystack = ` ${normalizeKey(
    `${event?.title || ''} ${event?.location || ''} ${event?.address || ''}`,
  )} `;
  const keys = cities === NON_LOCAL_CITIES ? NON_LOCAL_KEYS : cities.map((city) => normalizeKey(city));

  return keys.some((city) => city && haystack.includes(` ${city} `));
}

/** Cabeçalho de um dia no formato "SEXTA · 11/12". */
export function dayLabel(value) {
  const date = parseLocalDate(value);
  const weekday = WEEKDAY.format(date).replace(/-feira$/i, '').toUpperCase();
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${weekday} · ${day}/${month}`;
}

/** Intervalo legível do fim de semana, ex.: "11 a 13 de dezembro". */
export function weekendLabel(events) {
  const dates = [...new Set(events.map((event) => datePart(event.date)).filter(Boolean))].sort();
  if (dates.length === 0) return '';

  const first = parseLocalDate(dates[0]);
  const last = parseLocalDate(dates[dates.length - 1]);
  const firstDay = first.getDate();
  const lastDay = last.getDate();
  const firstMonth = MONTH.format(first);
  const lastMonth = MONTH.format(last);

  if (firstDay === lastDay && first.getMonth() === last.getMonth()) {
    return `${firstDay} de ${firstMonth}`;
  }

  if (first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear()) {
    return `${firstDay} a ${lastDay} de ${firstMonth}`;
  }

  return `${firstDay} de ${firstMonth} a ${lastDay} de ${lastMonth}`;
}

/** "19:00" -> "19h"; "19:30" -> "19h30"; sem horário -> null. */
export function formatTimeShort(value) {
  const match = String(value || '').match(/(\d{2}):(\d{2})/);
  if (!match) return null;
  return match[2] === '00' ? `${match[1]}h` : `${match[1]}h${match[2]}`;
}

function dayMonth(date) {
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Intervalo compacto para eventos que acontecem em mais de um dia.
 * "11–13/12", "11, 12 e 13/12" ou "28/11 a 01/12".
 */
export function formatDateRange(values) {
  const dates = [...new Set((values || []).map(datePart).filter(Boolean))].sort();
  if (dates.length === 0) return '';
  if (dates.length === 1) return dayMonth(parseLocalDate(dates[0]));

  const parsed = dates.map((value) => parseLocalDate(value));
  const first = parsed[0];
  const last = parsed[parsed.length - 1];
  const sameMonth =
    first.getMonth() === last.getMonth() && first.getFullYear() === last.getFullYear();

  if (sameMonth) {
    const consecutive = parsed.every((date, index) => {
      if (index === 0) return true;
      return (date.getTime() - parsed[index - 1].getTime()) / 86400000 === 1;
    });

    if (consecutive) {
      return `${first.getDate()}–${last.getDate()}/${String(first.getMonth() + 1).padStart(2, '0')}`;
    }

    return `${parsed.map((date) => date.getDate()).join(', ')}/${String(first.getMonth() + 1).padStart(2, '0')}`;
  }

  return `${dayMonth(first)} a ${dayMonth(last)}`;
}

/**
 * Mescla o mesmo evento publicado em dias diferentes (ex.: festival de sexta
 * a domingo) em um único item com `carouselDates`. Evita gastar slides com o
 * mesmo flyer e libera espaço para mais eventos únicos.
 */
export function mergeRepeatedEvents(events) {
  const groups = new Map();

  for (const event of events) {
    const key = `${normalizeKey(event.title)}|${normalizeKey(event.location)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  }

  const merged = [];

  for (const group of groups.values()) {
    const sorted = [...group].sort(
      (a, b) => parseLocalDate(a.date).getTime() - parseLocalDate(b.date).getTime(),
    );
    const first = sorted[0];
    const dates = [...new Set(sorted.map((event) => datePart(event.date)).filter(Boolean))].sort();

    merged.push({ ...first, carouselDates: dates });
  }

  return merged.sort((a, b) => {
    const delta = parseLocalDate(a.date).getTime() - parseLocalDate(b.date).getTime();
    if (delta !== 0) return delta;
    return a.title.localeCompare(b.title, 'pt-BR');
  });
}

function compareEventDate(a, b) {
  const delta = parseLocalDate(a.date).getTime() - parseLocalDate(b.date).getTime();
  if (delta !== 0) return delta;
  return a.title.localeCompare(b.title, 'pt-BR');
}

/**
 * Um representante por categoria: o evento mais antigo (primeira data/hora)
 * daquela categoria no fim de semana. É a regra de seleção das imagens do post
 * quando o carrossel tem limite de 10 slides.
 */
export function selectOldestPerCategory(events) {
  const byCategory = new Map();

  for (const event of events) {
    const current = byCategory.get(event.category);
    if (!current || compareEventDate(event, current) < 0) {
      byCategory.set(event.category, event);
    }
  }

  return [...byCategory.values()].sort(compareEventDate);
}

/**
 * Preview visual: os primeiros eventos da seleção por categoria, na ordem
 * cronológica.
 */
export function selectPreviewEvents(events, count = 3) {
  return selectOldestPerCategory(events).slice(0, count);
}

/** Linha compacta da legenda: "• 19h · Forró do Mercado · Mercado das Artes". */
export function eventLine(event, { titleMax = 52, includeLocation = true } = {}) {
  const dates = event.carouselDates ?? [datePart(event.date)];
  const range = dates.length > 1 ? formatDateRange(dates) : null;
  const time = formatTimeShort(eventTime(event));
  const title = clampText(event.title, titleMax);
  const location = includeLocation ? clampText(event.location, 30) : '';

  const pieces = [];
  if (range) pieces.push(range);
  if (time) pieces.push(time);
  pieces.push(title);
  if (location) pieces.push(location);

  return `• ${pieces.join(' · ')}`;
}

/** Agrupa eventos por dia preservando a ordem recebida. */
export function groupEventsByDay(events) {
  const groups = new Map();

  for (const event of events) {
    const key = datePart(event.date);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  }

  return [...groups.entries()].map(([key, items]) => ({
    key,
    label: dayLabel(key),
    events: items,
  }));
}

function captionHeader(events) {
  const count = events.length;
  const noun = count === 1 ? 'evento' : 'eventos';
  return `🎭 FIM DE SEMANA EM MACEIÓ\n${weekendLabel(events)} · ${count} ${noun}\n\n`;
}

function captionFooter(siteUrl) {
  return `\n\n📍 Programação completa: ${siteUrl}/eventos/fim-de-semana/\n📲 Salve este post e compartilhe.\n\n#Maceio #AgendaMaceio #FimDeSemana #Cultura #Eventos`;
}

function renderCaption(events, { siteUrl, titleMax, includeLocation }) {
  const body = groupEventsByDay(events)
    .map(
      (group) =>
        `${group.label}\n${group.events
          .map((event) => eventLine(event, { titleMax, includeLocation }))
          .join('\n')}`,
    )
    .join('\n\n');

  return `${captionHeader(events)}${body}${captionFooter(siteUrl)}`;
}

/**
 * Monta a legenda priorizando incluir todos os eventos. Se nem o formato mais
 * compacto couber, corta os últimos e informa quantos ficaram no link.
 */
export function buildCaption({
  events,
  siteUrl = 'https://agenda.maceio.br',
  maxChars = CAPTION_MAX_CHARS,
}) {
  const variants = [
    { titleMax: 56, includeLocation: true },
    { titleMax: 48, includeLocation: true },
    { titleMax: 56, includeLocation: false },
    { titleMax: 44, includeLocation: false },
    { titleMax: 34, includeLocation: false },
  ];

  for (const variant of variants) {
    const text = renderCaption(events, { siteUrl, ...variant });
    if (text.length <= maxChars) {
      return {
        text,
        included: events.length,
        omitted: 0,
        variant,
        length: text.length,
      };
    }
  }

  const variant = variants[variants.length - 1];
  const header = captionHeader(events);
  const footer = captionFooter(siteUrl);
  const lines = [];

  for (const group of groupEventsByDay(events)) {
    lines.push({ type: 'day', text: group.label });
    for (const event of group.events) {
      lines.push({ type: 'event', text: eventLine(event, variant) });
    }
  }

  const includedLines = [];
  let included = 0;
  const budget = maxChars - 40; // margem para o aviso de eventos omitidos

  for (const line of lines) {
    const nextIncluded = included + (line.type === 'event' ? 1 : 0);
    const nextLines = [...includedLines, line.text];
    const candidate = `${header}${nextLines.join('\n')}${footer}`;

    if (candidate.length > budget) break;

    includedLines.push(line.text);
    included = nextIncluded;
  }

  // Não deixa um cabeçalho de dia órfão no fim.
  while (includedLines.length > 0) {
    const last = lines.find((line) => line.text === includedLines[includedLines.length - 1]);
    if (last?.type !== 'day') break;
    includedLines.pop();
  }

  const omitted = events.length - included;
  const tail = omitted > 0 ? `\n\n+ ${omitted} eventos no link` : '';
  const text = `${header}${includedLines.join('\n')}${tail}${footer}`;

  return {
    text,
    included,
    omitted,
    variant,
    length: text.length,
  };
}

/**
 * Monta o carrossel com limite de 10 slides: capa + um evento por categoria
 * (o mais antigo de cada) + CTA. Os demais eventos continuam na legenda e na
 * agenda do site.
 */
export function allocateSlides(events, { maxSlides = INSTAGRAM_MAX_SLIDES } = {}) {
  const maxEventSlides = Math.max(0, maxSlides - 2);
  const bigEvents = selectOldestPerCategory(events).slice(0, maxEventSlides);
  const selectedIds = new Set(bigEvents.map((event) => event.id));
  const notSelected = events.filter((event) => !selectedIds.has(event.id));

  const slides = [
    { type: 'cover' },
    ...bigEvents.map((event) => ({ type: 'event', event })),
    { type: 'cta' },
  ];

  return {
    slides,
    bigEvents,
    notSelected,
    totalSlides: slides.length,
  };
}
