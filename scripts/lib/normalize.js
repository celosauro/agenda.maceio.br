/**
 * Normalização, deduplicação, cache e limpeza dos eventos do Instagram.
 */
import fs from 'fs';
import path from 'path';

const MACEIO_TZ = 'America/Maceio';
const IMAGE_PREFIX = '/images/instagram/';

export function todayInMaceio() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MACEIO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const get = (type) => parts.find((part) => part.type === type)?.value || '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function addDays(dateString, days) {
  const date = new Date(`${dateString}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function sanitizeId(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeKey(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractTimeFromDate(date) {
  const match = String(date || '').match(/T(\d{2}:\d{2})/);
  return match ? match[1] : null;
}

function normalizeDate(date, time) {
  if (!date) return '';

  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return time ? `${date}T${time}:00` : date;
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(date)) {
    return date.slice(0, 19);
  }

  return date;
}

/**
 * Converte um evento bruto (heurístico ou Gemini) para o formato Event do app.
 */
export function normalizeEvent(raw, { item, profile, extraction, index = 0 }) {
  const time = raw.time || extractTimeFromDate(raw.date);
  const date = normalizeDate(raw.date, time);
  const username = profile?.username || item?.ownerUsername || 'desconhecido';
  const mediaId = sanitizeId(item?.id || item?.shortCode || 'sem-id');

  return {
    id: `ig-${sanitizeId(username)}-${mediaId}-${index}`,
    title: (raw.title || '').trim(),
    category: raw.category || profile?.category || 'SHOW',
    thumbnail: raw.thumbnail || '',
    date,
    time: time || null,
    description: (raw.description || '').trim(),
    location: (raw.location || profile?.defaultLocation || '').trim(),
    address: (raw.address || profile?.defaultAddress || '').trim(),
    price: typeof raw.price === 'number' && Number.isFinite(raw.price) ? raw.price : null,
    priceNote: raw.priceNote || null,
    ticketUrl: raw.ticketUrl || null,
    destaque: raw.destaque || 'nao',
    source: 'instagram',
    sourceType: 'post',
    sourceUsername: username,
    sourceUrl: item?.url || item?.permalink || null,
    extraction: extraction || 'heuristic',
  };
}

export function eventDedupeKey(event) {
  const date = String(event.date || '').slice(0, 10);
  return `${date}|${normalizeKey(event.title)}|${normalizeKey(event.location)}`;
}

function completeness(event) {
  return (
    (event.description ? Math.min(event.description.length, 300) : 0) +
    (event.time ? 20 : 0) +
    (event.price !== null && event.price !== undefined ? 10 : 0) +
    (event.address ? 10 : 0) +
    (event.thumbnail ? 10 : 0) +
    (event.ticketUrl ? 5 : 0)
  );
}

/**
 * Deduplica mantendo a versão mais completa de cada evento.
 */
export function dedupeEvents(events) {
  const byKey = new Map();

  for (const event of events) {
    const key = eventDedupeKey(event);
    const existing = byKey.get(key);

    if (!existing || completeness(event) > completeness(existing)) {
      byKey.set(key, event);
    }
  }

  return [...byKey.values()];
}

/**
 * Remove eventos anteriores a `days` dias atrás.
 */
export function pruneEvents(events, days = 2) {
  const cutoff = addDays(todayInMaceio(), -days);
  return events.filter((event) => String(event.date || '').slice(0, 10) >= cutoff);
}

export function loadJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;

  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (error) {
    console.warn(`  ⚠️ Não foi possível ler ${file}: ${error.message}`);
    return fallback;
  }
}

export function saveJson(file, data) {
  const dir = path.dirname(file);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
}

export function imageFilename({ timestamp, username, mediaId, url }) {
  const date = String(timestamp || new Date().toISOString()).slice(0, 10);
  const extMatch = String(url || '').match(/\.(jpg|jpeg|png|webp)(?:\?|$)/i);
  const ext = extMatch ? extMatch[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg';
  return `${date}-${sanitizeId(username)}-${sanitizeId(mediaId)}.${ext}`;
}

/**
 * Apaga imagens de public/images/instagram que não são referenciadas por
 * nenhum evento ativo.
 */
export function removeOrphanImages(imagesDir, events) {
  if (!fs.existsSync(imagesDir)) return 0;

  const referenced = new Set(
    events
      .map((event) => event.thumbnail || '')
      .filter((thumbnail) => thumbnail.startsWith(IMAGE_PREFIX))
      .map((thumbnail) => thumbnail.slice(IMAGE_PREFIX.length)),
  );

  let removed = 0;

  for (const entry of fs.readdirSync(imagesDir)) {
    if (entry === '.gitkeep') continue;
    if (referenced.has(entry)) continue;

    const fullPath = path.join(imagesDir, entry);
    if (fs.statSync(fullPath).isFile()) {
      fs.unlinkSync(fullPath);
      removed += 1;
    }
  }

  return removed;
}
