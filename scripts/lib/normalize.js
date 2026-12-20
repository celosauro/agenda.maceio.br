/**
 * Normalização, deduplicação, cache e limpeza dos eventos do Instagram.
 */
import fs from 'fs';
import path from 'path';

import {
  detectDanceFormat,
  detectDanceStyles,
  normalizeDanceFormat,
  normalizeDanceStyles,
} from './dance-styles.js';
import { canonicalVenueSlug } from './venues.mjs';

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
  const category = raw.category || profile?.category || 'SHOW';

  // Estilo e formato só existem em eventos de dança classificados como tal.
  // O estilo nunca é herdado do perfil.
  const danceText = `${raw.title || ''} ${raw.description || ''}`;
  const isDance = category === 'DANCA';
  let danceStyles = isDance ? normalizeDanceStyles(raw.danceStyles) : [];
  if (isDance && danceStyles.length === 0) {
    danceStyles = detectDanceStyles(danceText);
  }
  const danceFormat = isDance
    ? normalizeDanceFormat(raw.danceFormat) || detectDanceFormat(danceText)
    : null;

  return {
    id: `ig-${sanitizeId(username)}-${mediaId}-${index}`,
    title: (raw.title || '').trim(),
    category,
    ...(isDance ? { danceStyles, danceFormat } : {}),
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
    mediaType: item?.type || null,
    sourceSlide:
      Number.isInteger(raw.slideIndex) && raw.slideIndex > 0 ? raw.slideIndex : null,
    extraction: extraction || 'heuristic',
  };
}

const DEDUPE_STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na',
  'nos', 'nas', 'para', 'pra', 'por', 'com', 'um', 'uma', 'uns', 'umas', 'que',
  'se', 'ao', 'aos', 'sua', 'seu', 'suas', 'seus', 'mais', 'como', 'dia', 'dias',
  'hoje', 'amanha', 'sexta', 'sabado', 'domingo', 'segunda', 'terca', 'quarta',
  'quinta', 'h', 'horas', 'hora', 'ingresso', 'ingressos', 'link', 'bio',
  'bilheteria', 'garanta', 'compre', 'entrada', 'free', 'gratis', 'gratuito',
  'evento', 'show', 'festa', 'noite', 'vai', 'vem', 'ser', 'esta', 'estao',
  'tem', 'ter', 'nossa', 'nosso', 'voce', 'voces', 'todos', 'todas', 'muito',
  'melhor', 'vibe',
]);

const GENERIC_VENUES = new Set(['maceio', 'maceio al', 'alagoas', 'al']);

// Tokens que, sozinhos, não identificam um espaço (cidade/estado/país).
const GENERIC_LOCATION_TOKENS = new Set(['maceio', 'alagoas', 'al', 'brasil', 'brazil']);

// Palavras que aparecem em quase todo post de evento e não ajudam a
// identificar o evento em si.
const DEDUPE_GENERIC_TOKENS = new Set([
  ...DEDUPE_STOPWORDS,
  'venda', 'vendas', 'compre', 'adquira', 'unique', 'sympla', 'eventim',
  'ticket', 'tickets', 'boteco', 'restaurante', 'espaco', 'shopping',
  'maceio', 'alagoas', 'ponta', 'verde', 'jatiuca', 'jaragua', 'farol',
  'pajucara', 'cruz', 'almas', 'viva', 'folia', 'brasil', 'barbosa',
  'stella', 'maris', 'turma', 'massa', 'convidados', 'atracoes',
  'programacao', 'abertura', 'verao', 'reveillon', 'festival', 'evento',
  'show', 'festa', 'noite', 'dia', 'dias', 'ingressos', 'ingresso',
  'bilheteria', 'link', 'bio', 'espero', 'esperamos', 'partiu', 'marca',
  'amigos', 'familia', 'vamos',
]);

function tokenize(text, minLength) {
  return normalizeKey(text)
    .split(' ')
    .map((token) => token.replace(/^[@._]+/, '').replace(/[._]+$/, ''))
    .filter((token) => token.length >= minLength);
}

function distinctiveTokens(event, minLength = 4) {
  return new Set(
    tokenize(`${event.title || ''} ${event.description || ''}`, minLength).filter(
      (token) => !DEDUPE_GENERIC_TOKENS.has(token),
    ),
  );
}

function descriptionSimilarity(a, b) {
  const ta = distinctiveTokens(a);
  const tb = distinctiveTokens(b);

  if (ta.size === 0 || tb.size === 0) {
    return { similarity: 0, shared: 0, containment: 0 };
  }

  let shared = 0;
  for (const token of ta) if (tb.has(token)) shared += 1;

  const minSize = Math.min(ta.size, tb.size);

  return {
    similarity: shared / (ta.size + tb.size - shared),
    shared,
    containment: minSize > 0 ? shared / minSize : 0,
  };
}

function tokens(text) {
  return new Set(
    tokenize(text, 3).filter((token) => !DEDUPE_STOPWORDS.has(token)),
  );
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0;

  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;

  return intersection / (a.size + b.size - intersection);
}

function containment(a, b) {
  if (a.size === 0 || b.size === 0) return 0;

  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;

  return intersection / Math.min(a.size, b.size);
}

function titleSimilarity(a, b) {
  const ta = tokens(a.title);
  const tb = tokens(b.title);

  // Títulos só com palavras genéricas: exige igualdade exata.
  if (ta.size === 0 || tb.size === 0) {
    return normalizeKey(a.title) === normalizeKey(b.title) ? 1 : 0;
  }

  // Evita juntar títulos curtos/genéricos só porque um está contido no outro.
  if (Math.min(ta.size, tb.size) < 2) return jaccard(ta, tb);

  return Math.max(jaccard(ta, tb), containment(ta, tb));
}

function extractMentions(text) {
  return new Set(
    (String(text || '').match(/@[a-z0-9._]+/gi) || []).map((mention) =>
      mention.slice(1).toLowerCase(),
    ),
  );
}

function sharedMentionCount(a, b) {
  const ma = extractMentions(`${a.title} ${a.description}`);
  const mb = extractMentions(`${b.title} ${b.description}`);

  let count = 0;
  for (const mention of ma) if (mb.has(mention)) count += 1;

  return count;
}

function isGenericVenue(location) {
  const key = normalizeKey(location);
  if (!key) return true;
  if (GENERIC_VENUES.has(key)) return true;

  return key
    .split(' ')
    .every((token) => GENERIC_LOCATION_TOKENS.has(token));
}

/**
 * Siglas e nomes do espaço costumam aparecer na descrição do evento que
 * trouxe a outra forma do nome (ex.: "DITEAL" no texto da exposição).
 */
function locationMentionedInEvent(venueKey, event) {
  if (!venueKey || venueKey.length < 5 || isGenericVenue(venueKey)) return false;

  const text = ` ${normalizeKey(`${event.title || ''} ${event.description || ''}`)} `;
  return text.includes(` ${venueKey} `);
}

function venueCompatible(a, b) {
  const ka = normalizeKey(a.location);
  const kb = normalizeKey(b.location);

  if (!ka || !kb) return true;
  if (isGenericVenue(ka) || isGenericVenue(kb)) return true;
  if (ka === kb || ka.includes(kb) || kb.includes(ka)) return true;

  // Nomes diferentes do mesmo local cadastrado em venue-aliases.json
  // (ex.: "REX BAR" e "Rex Jazz Bar - Jaraguá").
  const slugA = canonicalVenueSlug(a);
  if (slugA && slugA === canonicalVenueSlug(b)) return true;

  return (
    locationMentionedInEvent(ka, b) || locationMentionedInEvent(kb, a)
  );
}

function eventMediaType(event) {
  if (event.mediaType) return event.mediaType;
  if (/\/reel\//i.test(event.sourceUrl || '')) return 'Video';
  return null;
}

function mediaRank(event) {
  const type = eventMediaType(event);
  if (type === 'Image') return 2;
  if (type === 'Video') return 0;
  // Desconhecido fica entre imagem e vídeo: não perde para vídeo, mas perde
  // para uma imagem confirmada.
  return 1;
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

function preferEvent(candidate, current) {
  const candidateRank = mediaRank(candidate);
  const currentRank = mediaRank(current);

  if (candidateRank !== currentRank) return candidateRank > currentRank;

  return completeness(candidate) > completeness(current);
}

function titleScore(event) {
  const titleTokens = tokens(event.title);
  const locationTokens = tokens(event.location);

  let score = titleTokens.size;
  for (const token of locationTokens) if (titleTokens.has(token)) score += 2;

  return score;
}

/** Fração de palavras que começam com maiúscula ("Feito Pipa" vs "dirigido por"). */
function titleCaseRatio(title) {
  const words = String(title || '').match(/[A-Za-zÀ-ÿ0-9]+/g) || [];
  if (words.length === 0) return 0;

  const capitalized = words.filter((word) => /^[A-ZÀ-Ý0-9]/.test(word)).length;
  return capitalized / words.length;
}

/** Trechos de legenda costumam começar em minúscula ou terminar em reticências. */
function looksLikeCaptionFragment(title) {
  const value = String(title || '').trim();
  if (!value) return true;

  return /^[a-zà-ÿ]/.test(value) || /\.\.\.$/.test(value);
}

function chooseTitle(preferred, other) {
  const a = preferred.title || '';
  const b = other.title || '';
  if (!a) return b;
  if (!b) return a;

  // Descarta fragmentos da legenda quando a outra versão tem nome de evento.
  const fragmentA = looksLikeCaptionFragment(a);
  const fragmentB = looksLikeCaptionFragment(b);
  if (fragmentA !== fragmentB) return fragmentA ? b : a;

  // Nome próprio ("Mística - 1 Ano de Festa") vence frase em caixa de texto
  // ("Chegou o momento de pedir aquela música...").
  const caseA = titleCaseRatio(a);
  const caseB = titleCaseRatio(b);
  if (Math.abs(caseA - caseB) >= 0.2) return caseA > caseB ? a : b;

  // Títulos equivalentes: prefere o mais curto, sem perder tokens distintivos.
  const scoreA = titleScore(preferred);
  const scoreB = titleScore(other);
  if (a.length !== b.length) {
    const shorter = a.length < b.length ? { title: a, score: scoreA } : { title: b, score: scoreB };
    const longerScore = a.length < b.length ? scoreB : scoreA;
    if (shorter.score >= longerScore - 1) return shorter.title;
  }

  return scoreB > scoreA ? b : a;
}

function locationScore(location) {
  const key = normalizeKey(location);
  return key
    .split(' ')
    .filter((token) => token.length >= 3 && !GENERIC_LOCATION_TOKENS.has(token))
    .length;
}

function chooseLocation(preferred, other) {
  // Prefere o nome do espaço ao genérico ("Maceió - AL") ou à sigla ("DITEAL").
  return locationScore(other.location) > locationScore(preferred.location)
    ? other.location
    : preferred.location;
}

/**
 * Combina o melhor de cada versão do mesmo evento, mantendo a identidade
 * (id, mídia, thumbnail e URL) da versão preferida.
 */
/** Ids que o evento absorveu em fusões; a curadoria antiga continua valendo por eles. */
function collectMergedIds(preferred, other) {
  const ids = new Set([...(preferred.mergedIds || []), other.id, ...(other.mergedIds || [])]);
  ids.delete(preferred.id);
  ids.delete(undefined);
  return [...ids];
}

function mergeEvents(preferred, other) {
  const mergedIds = collectMergedIds(preferred, other);

  return {
    ...preferred,
    ...(mergedIds.length > 0 ? { mergedIds } : {}),
    title: chooseTitle(preferred, other),
    description:
      (other.description || '').length > (preferred.description || '').length
        ? other.description
        : preferred.description,
    time: preferred.time || other.time || null,
    ticketUrl: preferred.ticketUrl || other.ticketUrl || null,
    location: chooseLocation(preferred, other),
    address: preferred.address || other.address || '',
    thumbnail: preferred.thumbnail || other.thumbnail || '',
    sourceSlide: preferred.sourceSlide ?? other.sourceSlide ?? null,
  };
}

/**
 * Mesmo evento quando:
 * - a data bate;
 * - o local é compatível;
 * - não são dois eventos distintos do mesmo post;
 * - e há sinal forte de conteúdo (título parecido ou menções em comum).
 */
function isSameEvent(a, b) {
  if (String(a.date || '').slice(0, 10) !== String(b.date || '').slice(0, 10)) return false;

  const timeA = a.time || String(a.date || '').match(/T(\d{2}:\d{2})/)?.[1] || null;
  const timeB = b.time || String(b.date || '').match(/T(\d{2}:\d{2})/)?.[1] || null;
  if (timeA && timeB && timeA !== timeB) return false;

  // Um post com vários eventos usa ids diferentes; não colapsar esses casos.
  if (a.sourceUrl && a.sourceUrl === b.sourceUrl && a.id !== b.id) return false;

  if (!venueCompatible(a, b)) return false;

  const titleSim = titleSimilarity(a, b);
  const sharedMentions = sharedMentionCount(a, b);
  const {
    similarity: descriptionSim,
    shared: sharedTokens,
    containment: descriptionContainment,
  } = descriptionSimilarity(a, b);

  // O nome do local aparece em quase todo post do mesmo espaço e não
  // identifica o evento. Dois eventos distintos do mesmo perfil podem ainda
  // coincidir no horário de "casa abre" (ex.: 20h). Por isso o sinal de
  // "mesmo evento em posts diferentes do mesmo perfil" só conta tokens que
  // não venham do nome do local.
  const venueTokens = new Set([
    ...tokenize(a.location || '', 4),
    ...tokenize(b.location || '', 4),
  ]);
  const tokensA = distinctiveTokens(a);
  const tokensB = distinctiveTokens(b);
  let sharedNonVenue = 0;
  for (const token of tokensA) {
    if (tokensB.has(token) && !venueTokens.has(token)) sharedNonVenue += 1;
  }

  const sameProfileSlot =
    Boolean(a.sourceUsername) &&
    a.sourceUsername === b.sourceUsername &&
    Boolean(timeA) &&
    timeA === timeB;

  return (
    titleSim >= 0.55 ||
    sharedMentions >= 2 ||
    (sharedMentions >= 1 && titleSim >= 0.25) ||
    (descriptionSim >= 0.35 && sharedTokens >= 4) ||
    (sharedTokens >= 6 && descriptionSim >= 0.2) ||
    // Descrição longa dilui o Jaccard; a contenção pega o caso em que a
    // versão curta é um subconjunto claro da longa (mesmo evento, posts
    // diferentes).
    (sharedTokens >= 4 && descriptionContainment >= 0.6) ||
    // Mesmo perfil/horário: títulos podem ser fragmentos de legenda e o nome
    // do evento pode cair nas stopwords; exige ao menos um token distintivo
    // que não seja o nome do local.
    (sameProfileSlot && sharedNonVenue >= 1)
  );
}

/**
 * Deduplica por identidade do evento, mantendo a versão preferida:
 * imagem > carrossel > vídeo e, em empate, a mais completa.
 */
export function dedupeEvents(events) {
  const byDay = new Map();

  for (const event of events) {
    const day = String(event.date || '').slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(event);
  }

  const result = [];

  for (const dayEvents of byDay.values()) {
    const clusters = [];

    for (const event of dayEvents) {
      const cluster = clusters.find((item) => isSameEvent(item.event, event));

      if (!cluster) {
        clusters.push({ event });
      } else if (preferEvent(event, cluster.event)) {
        cluster.event = mergeEvents(event, cluster.event);
      } else {
        cluster.event = mergeEvents(cluster.event, event);
      }
    }

    result.push(...clusters.map((cluster) => cluster.event));
  }

  return result;
}

/**
 * Reprocessar um post recria os eventos dele; o histórico de ids absorvidos
 * precisa passar para o evento recriado com o mesmo id.
 */
export function carryMergedIds(replaced, fresh) {
  const history = new Map(
    replaced.filter((event) => event.mergedIds).map((event) => [event.id, event.mergedIds]),
  );

  return fresh.map((event) =>
    history.has(event.id) ? { ...event, mergedIds: history.get(event.id) } : event,
  );
}

/**
 * Remove eventos anteriores a `days` dias atrás.
 *
 * O padrão é 365 dias para manter um arquivo consultável: as páginas de
 * eventos passados continuam acessíveis (e indexáveis) em vez de virar
 * "evento não encontrado" poucos dias depois.
 */
export function pruneEvents(events, days = 365) {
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

export function imageFilename({ timestamp, username, mediaId, url, index = 1 }) {
  const date = String(timestamp || new Date().toISOString()).slice(0, 10);
  const extMatch = String(url || '').match(/\.(jpg|jpeg|png|webp)(?:\?|$)/i);
  const ext = extMatch ? extMatch[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg';
  const slideSuffix = Number.isInteger(index) && index > 1 ? `-s${index}` : '';
  return `${date}-${sanitizeId(username)}-${sanitizeId(mediaId)}${slideSuffix}.${ext}`;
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
