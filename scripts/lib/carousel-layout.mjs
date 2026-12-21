/**
 * Seleção e diagramação do carrossel de Instagram do fim de semana.
 *
 * As regras de quem é destaque ficam em `scripts/lib/highlights.mjs` (commit
 * 8e01ad3): este módulo só distribui os destaques em slides e monta a legenda.
 * Tudo aqui é puro e testável, sem tocar em disco ou em serviços externos.
 */

import { eventTime, normalizeKey, parseLocalDate, todayISO } from './events.mjs';
import { WEEKEND_COPY } from './carousel-copy.mjs';

export const CAROUSEL_WIDTH = 1080;
export const CAROUSEL_HEIGHT = 1350;

/** Limite do carrossel na API do Instagram (imagens e vídeos somados). */
export const INSTAGRAM_MAX_SLIDES = 20;

/** Eventos por grade, na ordem de preferência. */
const GRID_SIZES = [4, 6];

/** Mínimo de destaques em tela cheia antes de recorrer a grades maiores. */
const MIN_HIGHLIGHT_SLIDES = 3;

/** Limite de legenda do Instagram. */
export const CAPTION_MAX_CHARS = 2200;

/**
 * Referência de largura da linha de evento. Acima disso a linha quebra no
 * celular; serve de aviso no `--dry-run`, não de corte — o título nunca é
 * truncado.
 */
export const CAPTION_LINE_HINT = 70;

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
 * daquela categoria na janela. São os destaques em tela cheia quando não cabe um
 * slide por evento.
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

const GENERIC_LOCATION_PARTS = new Set(['maceio', 'alagoas', 'al', 'brasil']);

/**
 * Local que não ajuda a identificar o evento: cidade, estado ou país. Nesses
 * casos a linha da legenda fica só com o título.
 */
export function isGenericLocation(value) {
  const parts = String(value || '')
    .split(/,|\/|\s+[-–—]\s+/)
    .map((part) => normalizeKey(part))
    .filter(Boolean);

  if (parts.length === 0) return true;
  return parts.every((part) => GENERIC_LOCATION_PARTS.has(part));
}

function titleIncludesLocation(title, location) {
  const titleKey = normalizeKey(title);
  const locationKey = normalizeKey(location);
  return titleKey.length > 0 && locationKey.length > 0 && titleKey.includes(locationKey);
}

function cleanCaptionTitle(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*(?:…|\.{3})+$/, '')
    .trim();
}

/**
 * Perfil do Instagram do local, derivado do perfil que publicou o evento.
 * Não há um campo próprio de perfil do espaço na coleta, então a legenda usa
 * `sourceUsername`; o `--dry-run` lista os casos para revisão, já que em
 * eventos anunciados por produtores ou artistas o perfil não é o do local.
 */
export function locationHandle(event) {
  const username = String(event?.sourceUsername || '')
    .trim()
    .replace(/^@+/, '')
    .trim();

  return username ? `@${username}` : null;
}


/** Corta em palavra inteira e garante um único "…" no fim. */
function truncateCaptionTitle(title, max) {
  if (title.length <= max) return title;
  if (max <= 1) return '…';

  const clean = title.replace(/\s*(?:…|\.{3})\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;

  const slice = clean.slice(0, max - 1);
  const cut = slice.replace(/\s+\S*$/, '').trim();
  return `${cut || slice.trim()}…`;
}

/**
 * Linha da legenda no padrão "• data título @perfil", ex.:
 * "• 12/12 19h Forró do Mercado @mercadodasartes31".
 *
 * O título entra inteiro e o perfil de origem do post vem no fim da linha.
 * Quando o evento não tem perfil, a linha usa o nome do local — e só quando ele
 * não é genérico e não repete o título.
 */
function composeEventLine(event, { includeLocation = true } = {}) {
  const dates = event.carouselDates?.length ? event.carouselDates : [datePart(event.date)];
  const range = formatDateRange(dates);
  const time = formatTimeShort(eventTime(event));
  const prefix = `• ${range}${time ? ` ${time}` : ''}`;
  const title = cleanCaptionTitle(event.title);
  const handle = includeLocation ? locationHandle(event) : null;

  if (handle) {
    return {
      text: title ? `${prefix} ${title} ${handle}` : `${prefix} ${handle}`,
      title,
      handle,
    };
  }

  const location = cleanCaptionTitle(event.location);
  const includeFallback =
    includeLocation &&
    location &&
    !isGenericLocation(location) &&
    !titleIncludesLocation(title, location);

  return {
    text: `${prefix} ${title}${includeFallback ? ` · ${location}` : ''}`,
    title,
    handle: null,
  };
}

/** Linha da legenda, ex.: "• 12/12 19h Forró do Mercado". */
export function eventLine(event, options = {}) {
  return composeEventLine(event, options).text;
}

/** Limite de texto alternativo dos slides de um único assunto. */
export const ALT_TEXT_MAX_CHARS = 100;

/** Limite da API para o texto alternativo; usado pela grade, que lista vários eventos. */
export const GRID_ALT_TEXT_MAX_CHARS = 1000;

function fitAltText(candidates) {
  const fit = candidates.find((text) => text.length <= ALT_TEXT_MAX_CHARS);
  if (fit) return fit;
  return truncateCaptionTitle(candidates[candidates.length - 1], ALT_TEXT_MAX_CHARS);
}

function altEventDate(event) {
  const dates = event.carouselDates?.length ? event.carouselDates : [datePart(event.date)];
  return [formatDateRange(dates), formatTimeShort(eventTime(event))].filter(Boolean).join(', ');
}

/**
 * Texto alternativo do slide de um evento. O local só entra se não for genérico
 * e não repetir o título; se passar do limite, o local e depois o título são
 * encurtados.
 */
export function eventAltText(event, { hasFlyer = true } = {}) {
  const title = cleanCaptionTitle(event.title);
  const date = altEventDate(event);
  const location = cleanCaptionTitle(event.location);
  const includeLocation =
    location && !isGenericLocation(location) && !titleIncludesLocation(title, location);
  const subject = hasFlyer ? 'Flyer do evento' : 'Card do evento';
  const dateText = date ? `, ${date}` : '';

  return fitAltText([
    `${subject} ${title}${dateText}${includeLocation ? `, em ${location}` : ''}.`,
    `${subject} ${title}${dateText}.`,
    `${subject} ${title}.`,
  ]);
}

/** Host sem protocolo e sem barra final, como aparece na legenda. */
function siteHost(siteUrl) {
  return String(siteUrl || '')
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
}

/** URL pública da agenda usada no QR code e na legenda. */
export function agendaUrl(siteUrl = 'https://agenda.maceio.br', copy = WEEKEND_COPY) {
  return `${String(siteUrl || '').replace(/\/+$/, '')}${copy.agendaPath}`;
}

/** Texto alternativo da capa do carrossel. */
export function coverAltText({ label, count, copy = WEEKEND_COPY }) {
  const events = `${count} ${count === 1 ? 'evento' : 'eventos'}`;
  const period = label ? `, ${label}` : '';
  const name = copy.cover.altName;

  return fitAltText([
    `Capa do carrossel ${name}${period}, com ${events} e flyers de destaque.`,
    `Capa do carrossel ${name}${period}, com ${events}.`,
    `Capa do carrossel ${name}${period}.`,
  ]);
}

/** Texto alternativo da contracapa com QR code. */
export function ctaAltText({ count, siteUrl = 'https://agenda.maceio.br', copy = WEEKEND_COPY }) {
  const url = `${siteHost(siteUrl)}${copy.agendaPath}`;

  return fitAltText([
    `Contracapa com QR code para ${url} e ${count} eventos.`,
    `Contracapa com QR code para ${url}.`,
    copy.cta.altFallback,
  ]);
}

/**
 * Texto alternativo do mosaico: título, data e local de cada evento. Se passar
 * do limite, saem os locais e, por último, os títulos são encurtados.
 */
export function gridAltText(events, copy = WEEKEND_COPY) {
  const count = `${events.length} ${events.length === 1 ? 'evento' : 'eventos'}`;
  const describe = ({ withLocation, maxTitle = Infinity }) => {
    const items = events.map((event) => {
      const clean = cleanCaptionTitle(event.title);
      const title = clean.length > maxTitle ? truncateCaptionTitle(clean, maxTitle) : clean;
      const location = cleanCaptionTitle(event.location);
      const showLocation =
        withLocation && !isGenericLocation(location) && !titleIncludesLocation(title, location);
      return [title, altEventDate(event), showLocation ? `em ${location}` : '']
        .filter(Boolean)
        .join(', ');
    });
    return `Mosaico com ${count} ${copy.grid.altSuffix}: ${items.join('; ')}.`;
  };

  const candidates = [
    describe({ withLocation: true }),
    describe({ withLocation: false }),
    describe({ withLocation: false, maxTitle: 80 }),
  ];
  return candidates.find((text) => text.length <= GRID_ALT_TEXT_MAX_CHARS) ?? candidates.at(-1);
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

function captionHeader(events, copy, label) {
  const count = events.length;
  const noun = count === 1 ? 'evento' : 'eventos';
  return `🎭 ${copy.caption.header}\n${label || weekendLabel(events)} · ${count} ${noun}\n\n`;
}

function captionFooter(siteUrl, copy) {
  return `\n\n📍 Programação completa:\n${siteHost(siteUrl)}${copy.agendaPath}\n📲 Salve este post e compartilhe.\n\n${copy.caption.hashtags}`;
}

/** Multi-dia primeiro, depois eventos com horário e, por fim, sem horário. */
function captionRank(event) {
  if ((event.carouselDates?.length ?? 0) > 1) return 0;
  return eventTime(event) ? 1 : 2;
}

function compareCaptionEvents(a, b) {
  const dayDelta = datePart(a.date).localeCompare(datePart(b.date));
  if (dayDelta !== 0) return dayDelta;

  const rankDelta = captionRank(a) - captionRank(b);
  if (rankDelta !== 0) return rankDelta;

  const timeA = eventTime(a) || '';
  const timeB = eventTime(b) || '';
  if (timeA !== timeB) return timeA.localeCompare(timeB);

  return a.title.localeCompare(b.title, 'pt-BR');
}

function renderCaptionBody(events) {
  const ordered = [...events].sort(compareCaptionEvents);

  return groupEventsByDay(ordered)
    .map((group) => group.events.map((event) => eventLine(event)).join('\n'))
    .join('\n\n');
}

function assembleCaption(header, body, footer, omitted) {
  const tail = omitted > 0 ? `\n\n+ ${omitted} eventos no link` : '';
  return `${header}${body}${tail}${footer}`;
}

/**
 * Monta a legenda no formato "• DD/MM hora Título @perfil", uma linha por
 * evento.
 *
 * O título nunca é cortado. Se a legenda passar do limite do Instagram, os
 * últimos eventos são omitidos e somados no aviso do link. Devolve também a
 * maior linha e as linhas acima de `CAPTION_LINE_HINT`, para o `--dry-run`
 * pedir curadoria em `src/data/editorial-titles.json`.
 */
export function buildCaption({
  events,
  siteUrl = 'https://agenda.maceio.br',
  maxChars = CAPTION_MAX_CHARS,
  copy = WEEKEND_COPY,
  label = null,
}) {
  const header = captionHeader(events, copy, label);
  const footer = captionFooter(siteUrl, copy);
  const ordered = [...events].sort(compareCaptionEvents);

  let includedEvents = ordered;
  let fullText = assembleCaption(header, renderCaptionBody(ordered), footer, 0);

  if (fullText.length > maxChars) {
    const budget = maxChars - 40; // margem para o aviso de eventos omitidos
    includedEvents = [];

    for (const event of ordered) {
      const candidate = renderCaptionBody([...includedEvents, event]);
      if (`${header}${candidate}${footer}`.length > budget) break;
      includedEvents.push(event);
    }

    const omitted = events.length - includedEvents.length;
    fullText = assembleCaption(header, renderCaptionBody(includedEvents), footer, omitted);
  }

  const lines = includedEvents.map((event) => ({
    event,
    ...composeEventLine(event),
  }));
  const maxLine = lines.reduce((max, line) => Math.max(max, line.text.length), 0);
  const longLines = lines
    .filter((line) => line.text.length > CAPTION_LINE_HINT)
    .map((line) => ({
      id: line.event.id,
      title: line.title,
      line: line.text,
    }));

  return {
    text: fullText,
    included: includedEvents.length,
    omitted: events.length - includedEvents.length,
    variant: { format: 'date-title-source' },
    length: fullText.length,
    maxLine,
    longLines,
  };
}

/** Divide a lista em `groupCount` grupos consecutivos de tamanho parecido. */
function splitEvenly(items, groupCount) {
  const groups = [];
  let start = 0;

  for (let index = 0; index < groupCount; index += 1) {
    const size = Math.ceil((items.length - start) / (groupCount - index));
    groups.push(items.slice(start, start + size));
    start += size;
  }

  return groups;
}

/**
 * Quantos destaques e de que tamanho são as grades para `total` eventos em
 * `slots` slides: prefere grades de 4 e reduz os destaques até o mínimo; só
 * depois passa para grades de 6.
 */
function planGrid(total, slots, highlightCount) {
  const most = Math.min(highlightCount, slots);
  const least = Math.min(MIN_HIGHLIGHT_SLIDES, most, Math.max(0, slots - 1));

  for (const gridSize of GRID_SIZES) {
    for (let count = most; count >= least; count -= 1) {
      if (count + Math.ceil((total - count) / gridSize) <= slots) {
        return { count, gridSize };
      }
    }
  }

  return { count: least, gridSize: GRID_SIZES.at(-1) };
}

/**
 * Monta o carrossel: capa + eventos + CTA, em até `maxSlides` slides.
 *
 * Se todos couberem, cada evento ganha um slide. Senão, os destaques (o mais
 * antigo de cada categoria) abrem o post e os demais seguem em grades. O que
 * exceder a capacidade fica em `notSelected`, do fim da ordem cronológica.
 */
export function allocateSlides(events, { maxSlides = INSTAGRAM_MAX_SLIDES } = {}) {
  const slots = Math.max(0, maxSlides - 2);
  const ordered = [...events].sort(compareEventDate);

  let bigEvents = ordered;
  let gridGroups = [];
  let notSelected = [];

  if (ordered.length > slots) {
    const highlights = selectOldestPerCategory(ordered);
    const { count, gridSize } = planGrid(ordered.length, slots, highlights.length);
    bigEvents = highlights.slice(0, count);

    const bigIds = new Set(bigEvents.map((event) => event.id));
    const rest = ordered.filter((event) => !bigIds.has(event.id));
    const capacity = (slots - count) * gridSize;
    const gridEvents = rest.slice(0, capacity);

    notSelected = rest.slice(capacity);
    gridGroups = splitEvenly(gridEvents, Math.ceil(gridEvents.length / gridSize));
  }

  const slides = [
    { type: 'cover' },
    ...bigEvents.map((event) => ({ type: 'event', event })),
    ...gridGroups.map((group) => ({ type: 'grid', events: group })),
    { type: 'cta' },
  ];

  return {
    slides,
    bigEvents,
    gridGroups,
    selectedEvents: [...bigEvents, ...gridGroups.flat()],
    notSelected,
    totalSlides: slides.length,
  };
}
