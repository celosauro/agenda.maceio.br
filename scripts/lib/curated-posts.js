/**
 * Posts curados de perfis que não ficam em Maceió.
 *
 * Alguns perfis de outras cidades anunciam eventos em Maceió de forma sazonal.
 * Em vez de monitorar todos os posts desses perfis, a curadoria lista apenas
 * as URLs que devem ser capturadas na aba `Posts` da planilha. A sincronização
 * exporta a aba para `src/data/curated-posts.json`, que o pipeline consome com
 * `--curated-posts`.
 *
 * Regras importantes:
 * - a lista é a fonte da verdade para esses posts; o perfil não precisa estar
 *   em `instagram-profiles.json`;
 * - todos os eventos extraídos de um post curado recebem `cityOverride: true`
 *   e, por isso, dispensam o filtro automático de cidade;
 * - `expira_em` é inclusivo e usa o fuso `America/Maceio`.
 */
import fs from 'node:fs';

import { isChurchLocation } from './church-location.js';
import { todayInMaceio } from './normalize.js';
import { normalizeUsername } from './profile-sync.js';

export const VALID_CATEGORIES = new Set([
  'SHOW',
  'SAMBA',
  'PAGODE',
  'FORRO',
  'TEATRO',
  'FESTIVAL',
  'STANDUP',
  'EXPOSICAO',
  'CINEMA',
  'DANCA',
  'BARZINHO',
  'NATAL',
  'GOSPEL',
]);

/** Ordem usada quando a aba não tem linha de cabeçalho. */
export const DEFAULT_COLUMNS = [
  'url',
  'profile',
  'category',
  'location',
  'address',
  'note',
  'expiresAt',
  'active',
];

/** Cabeçalhos aceitos na aba (normalizados sem acento/espaços). */
const HEADER_ALIASES = {
  url: ['url', 'post', 'link', 'instagram', 'publicacao', 'posturl', 'urldopost'],
  profile: ['perfil', 'profile', 'username', 'usuario', 'handle', 'conta'],
  category: ['categoria', 'category', 'tipo'],
  location: ['local', 'location', 'localizacao', 'venue', 'espaco', 'nomedolocal'],
  address: ['endereco', 'address', 'localdoevento'],
  note: ['observacao', 'note', 'nota', 'comentario', 'descricao'],
  expiresAt: ['expiraem', 'expira', 'expiracao', 'expires', 'expiresat', 'validade', 'ate'],
  active: ['ativo', 'active', 'habilitado', 'enabled', 'status'],
};

function normalizeKey(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function compactKey(value) {
  return normalizeKey(value).replace(/\s+/g, '');
}

const HEADER_LOOKUP = new Map();
for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
  for (const alias of aliases) HEADER_LOOKUP.set(compactKey(alias), field);
}

function cellValue(row, index) {
  if (!Array.isArray(row) || index === undefined || index < 0) return '';
  return String(row[index] ?? '').trim();
}

/**
 * Normaliza uma URL de post/reel para a forma canônica usada na Apify.
 * Aceita `instagram.com/p/CODIGO/`, `instagram.com/usuario/reel/CODIGO/`,
 * query string e barra final.
 */
export function normalizePostUrl(value) {
  const match = String(value || '').match(
    /instagram\.com\/(?:([^/?#\s]+)\/)?(?:p|reel|reels)\/([A-Za-z0-9_-]+)/i,
  );

  if (!match) return null;

  const username = normalizeUsername(match[1] || '');
  const shortcode = match[2];

  return {
    url: `https://www.instagram.com/p/${shortcode}/`,
    shortcode,
    username,
  };
}

/** Extrai apenas o shortcode de uma URL de post/reel. */
export function postShortcode(value) {
  return normalizePostUrl(value)?.shortcode || '';
}

/** Normaliza uma categoria da planilha para as chaves de `EventCategory`. */
export function normalizeCategory(value) {
  const compact = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');

  if (!compact) return null;

  const aliases = {
    STANDUPCOMEDY: 'STANDUP',
    EXPOSICAO: 'EXPOSICAO',
    FORRO: 'FORRO',
    DANCA: 'DANCA',
    NATALINO: 'NATAL',
    LOUVOR: 'GOSPEL',
    WORSHIP: 'GOSPEL',
    MUSICACRISTA: 'GOSPEL',
  };

  const category = aliases[compact] || compact;
  return VALID_CATEGORIES.has(category) ? category : null;
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

/**
 * Converte `AAAA-MM-DD` ou `DD/MM/AAAA` em `AAAA-MM-DD`.
 * Retorna `null` para valores vazios ou inválidos.
 */
export function normalizeExpiry(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;

  let year;
  let month;
  let day;

  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
  if (iso) {
    [, year, month, day] = iso;
  } else {
    const br = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
    if (!br) return null;
    day = br[1];
    month = br[2];
    year = br[3];
    if (year.length === 2) year = `20${year}`;
  }

  const isoDate = `${year}-${pad2(month)}-${pad2(day)}`;
  const parsed = new Date(`${isoDate}T12:00:00Z`);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() + 1 !== Number(month) ||
    parsed.getUTCDate() !== Number(day)
  ) {
    return null;
  }

  return isoDate;
}

/** Interpreta `sim/nao`, `true/false`, `1/0`; vazio usa o padrão. */
export function parseActive(value, fallback = true) {
  const key = normalizeKey(value);
  if (!key) return fallback;

  if (['nao', 'no', 'false', '0', 'off', 'inativo', 'desativado'].includes(key)) {
    return false;
  }

  if (['sim', 'yes', 'true', '1', 'on', 'ativo', 'habilitado'].includes(key)) {
    return true;
  }

  return fallback;
}

function isHeaderRow(row) {
  if (!Array.isArray(row)) return false;

  return row.some((cell) => HEADER_LOOKUP.has(compactKey(cell)));
}

function buildColumnMap(headerRow) {
  const map = {};

  headerRow.forEach((cell, index) => {
    const field = HEADER_LOOKUP.get(compactKey(cell));
    if (field && map[field] === undefined) map[field] = index;
  });

  return map;
}

function defaultColumnMap() {
  return Object.fromEntries(DEFAULT_COLUMNS.map((field, index) => [field, index]));
}

/**
 * Lê as linhas da aba `Posts` (com ou sem cabeçalho) e devolve posts e
 * contextos de perfil. Linhas inválidas, inativas ou expiradas são reportadas
 * separadamente para o log do sync.
 */
export function parseCuratedPostRows(rows = [], { today = todayInMaceio() } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const hasHeader = isHeaderRow(list[0]);
  const columns = hasHeader ? buildColumnMap(list[0]) : defaultColumnMap();
  const dataRows = hasHeader ? list.slice(1) : list;

  const postsByShortcode = new Map();
  const profiles = new Map();
  const ignored = [];
  const expired = [];
  const duplicates = [];
  const warnings = [];

  const get = (row, field) => cellValue(row, columns[field]);

  dataRows.forEach((row, index) => {
    const rowNumber = index + (hasHeader ? 2 : 1);
    const urlValue = get(row, 'url');

    if (!urlValue) return;

    const normalized = normalizePostUrl(urlValue);
    if (!normalized) {
      ignored.push({ row: rowNumber, value: urlValue, reason: 'URL de post inválida' });
      return;
    }

    const sheetProfile = normalizeUsername(get(row, 'profile'));
    const username = sheetProfile || normalized.username || '';

    const rawCategory = get(row, 'category');
    const category = normalizeCategory(rawCategory);
    if (rawCategory && !category) {
      warnings.push(
        `Linha ${rowNumber}: categoria "${rawCategory}" desconhecida; usando a categoria do perfil.`,
      );
    }

    const location = get(row, 'location');
    const address = get(row, 'address');
    const note = get(row, 'note');

    const rawExpiry = get(row, 'expiresAt');
    const expiresAt = normalizeExpiry(rawExpiry);
    if (rawExpiry && !expiresAt) {
      warnings.push(
        `Linha ${rowNumber}: validade "${rawExpiry}" inválida; o post fica sem expiração.`,
      );
    }

    const active = parseActive(get(row, 'active'));
    if (!active) {
      ignored.push({ row: rowNumber, value: normalized.url, reason: 'post inativo' });
      return;
    }

    if (expiresAt && String(today) > expiresAt) {
      expired.push({ row: rowNumber, value: normalized.url, expiresAt });
      return;
    }

    if (postsByShortcode.has(normalized.shortcode)) {
      duplicates.push({ row: rowNumber, value: normalized.url });
    }

    const post = {
      url: normalized.url,
      shortcode: normalized.shortcode,
      ...(username ? { profile: username } : {}),
      ...(category ? { category } : {}),
      ...(location ? { location } : {}),
      ...(address ? { address } : {}),
      ...(note ? { note } : {}),
      ...(expiresAt ? { expiresAt } : {}),
    };

    // A última linha vence em caso de duplicidade, permitindo corrigir um post
    // adicionando uma linha mais abaixo sem apagar a original.
    postsByShortcode.set(normalized.shortcode, post);

    if (username) {
      const current = profiles.get(username) || {
        username,
        curated: true,
      };

      // O contexto do perfil é só um padrão de extração. Mantemos o primeiro
      // valor informado para não deixar o último post sobrescrever o local dos
      // demais; o override específico do post continua valendo em `post`.
      const next = { ...current };
      if (!next.category && category) next.category = category;
      if (!next.defaultLocation && location) next.defaultLocation = location;
      if (!next.defaultAddress && address) next.defaultAddress = address;

      profiles.set(username, next);
    }
  });

  return {
    posts: [...postsByShortcode.values()],
    profiles: [...profiles.values()],
    ignored,
    expired,
    duplicates,
    warnings,
  };
}

/**
 * Combina o contexto da aba com o perfil monitorado (quando existir).
 * Retorna apenas os perfis citados pela curadoria, já com defaults úteis.
 */
export function mergeCuratedProfiles(monitoredProfiles = [], curatedProfiles = []) {
  const monitored = new Map();

  for (const profile of monitoredProfiles) {
    const username = normalizeUsername(profile?.username);
    if (username) monitored.set(username, profile);
  }

  return curatedProfiles
    .map((curated) => {
      const username = normalizeUsername(curated?.username);
      if (!username) return null;

      const existing = monitored.get(username) || {};

      return {
        ...existing,
        ...curated,
        username,
        category: curated.category || existing.category || 'SHOW',
        defaultLocation:
          curated.defaultLocation || existing.defaultLocation || existing.name || username,
        defaultAddress: curated.defaultAddress || existing.defaultAddress || 'Maceió - AL',
        curated: true,
      };
    })
    .filter(Boolean);
}

/** Monta o objeto gravado em `src/data/curated-posts.json`. */
export function buildCuratedPosts({ rows, monitoredProfiles = [], today = todayInMaceio() }) {
  const parsed = parseCuratedPostRows(rows, { today });

  return {
    ...parsed,
    profiles: mergeCuratedProfiles(monitoredProfiles, parsed.profiles),
  };
}

/**
 * Lê o JSON gerado pelo sync. Arquivo ausente ou inválido vira lista vazia,
 * para o pipeline não quebrar em uma primeira execução.
 */
export function loadCuratedPosts(file) {
  const empty = { sheet: '', profiles: [], posts: [] };
  if (!file || !fs.existsSync(file)) return empty;

  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return {
      sheet: data?.sheet || '',
      profiles: Array.isArray(data?.profiles) ? data.profiles : [],
      posts: Array.isArray(data?.posts) ? data.posts : [],
    };
  } catch (error) {
    console.warn(`  ⚠️ Não foi possível ler ${file}: ${error.message}`);
    return empty;
  }
}

/** Um post curado está ativo até o fim do dia de `expiresAt` em Maceió. */
export function isCuratedPostActive(post, today = todayInMaceio()) {
  if (!post || post.active === false) return false;
  if (post.expiresAt && String(today) > String(post.expiresAt)) return false;
  return true;
}

/** Cache satisfatório: post já rendeu eventos por heurística ou Gemini. */
export function curatedCacheEntrySatisfied(entry) {
  if (!entry || typeof entry !== 'object') return false;
  // Post processado, mas todos os eventos foram descartados por serem de outra
  // cidade. Não precisa voltar à Apify/Gemini a cada execução; use --force para
  // reprocessar depois de corrigir a legenda/curadoria.
  if (entry.outsideCity === true) return true;

  // Post processado com a curadoria ativa e sem evento: não há por que gastar
  // Apify/Gemini de novo a cada 6h. `--force` continua disponível.
  if (entry.curated === true && ['skipped', 'needs-review'].includes(entry.method)) {
    return true;
  }

  if (!['heuristic', 'gemini'].includes(entry.method)) return false;
  return Array.isArray(entry.eventIds) && entry.eventIds.length > 0;
}

/**
 * Posts curados sem eventos no cache precisam ser reprocessados: podem ter
 * sido descartados pelo filtro de cidade antes de a curadoria existir.
 */
export function shouldReprocessCuratedCacheEntry(entry) {
  return !curatedCacheEntrySatisfied(entry);
}

/** Índice shortcode -> entrada de cache, usando o permalink salvo. */
export function buildCuratedCacheIndex(cache = {}) {
  const index = new Map();

  for (const entry of Object.values(cache || {})) {
    if (!entry || typeof entry !== 'object') continue;
    const shortcode = postShortcode(entry.permalink);
    if (shortcode) index.set(shortcode, entry);
  }

  return index;
}

/**
 * Aplica a curadoria ao evento extraído: liga o bypass de cidade e sobrescreve
 * categoria/local/endereço quando a planilha informou esses campos.
 */
export function applyCuratedContext(event, post = {}) {
  const next = { ...event, cityOverride: true };

  // Evento em igreja é Gospel, a menos que a planilha diga outra coisa.
  const category = post.category || (isChurchLocation(post.location) ? 'GOSPEL' : null);

  if (category) {
    next.category = category;
    if (category !== 'DANCA') {
      delete next.danceStyles;
      delete next.danceFormat;
    }
  }

  if (post.location) next.location = post.location;
  if (post.address) next.address = post.address;

  return next;
}
