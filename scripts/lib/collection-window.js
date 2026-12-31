/**
 * Janela de coleta e limite de posts por perfil.
 *
 * A janela é relativa ao início de cada execução. O workflow roda a cada 6h;
 * uma janela de 6h15 evita buracos causados por atraso do cron sem pagar de
 * novo por quase todos os posts, como aconteceria com 24h ou 7h.
 */

// 6h15 = 375 minutos. O schema do actor aceita apenas uma unidade relativa
// ("375 minutes"), não "6 hours 15 minutes".
export const DEFAULT_POSTS_NEWER_THAN = '375 minutes';
export const DEFAULT_MAX_POSTS_PER_PROFILE = 3;

// Mesmo formato aceito pelo campo onlyPostsNewerThan do instagram-scraper:
// data ISO (YYYY-MM-DD ou completa, com Z opcional) ou "<n> <unidade>".
const WINDOW_PATTERN =
  /^(?:\d{4})-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?:T[0-2]\d:[0-5]\d(?::[0-5]\d)?(?:\.\d+)?Z?)?$|^\d+\s*(?:minute|hour|day|week|month|year)s?$/i;

export function isValidCollectionWindow(value) {
  return WINDOW_PATTERN.test(String(value ?? '').trim());
}

function normalizeWindow(value) {
  const window = String(value ?? '').trim();
  return window || null;
}

/**
 * Resolve a janela na ordem: --since > APIFY_POSTS_NEWER_THAN > padrão.
 * Um valor inválido falha cedo, antes de gastar uma chamada na Apify.
 */
export function resolveCollectionWindow({ since, envValue } = {}) {
  const explicit = normalizeWindow(since) ?? normalizeWindow(envValue);
  if (!explicit) return DEFAULT_POSTS_NEWER_THAN;

  if (!isValidCollectionWindow(explicit)) {
    throw new Error(
      `Janela de coleta inválida: "${explicit}". Use, por exemplo, ` +
        '"375 minutes", "7 hours", "2 days" ou uma data ISO (2026-12-01).',
    );
  }

  return explicit;
}

function positiveInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

/**
 * Lê o teto global (MAX_POSTS_PER_PROFILE), caindo para 3 quando inválido.
 */
export function resolveMaxPostsPerProfile(value) {
  return positiveInteger(value) ?? DEFAULT_MAX_POSTS_PER_PROFILE;
}

/**
 * Limite efetivo de posts de um perfil.
 *
 * --limit é uma ferramenta manual e sobrepõe o teto global; sem ele, vale o
 * menor valor entre maxPosts do perfil e MAX_POSTS_PER_PROFILE.
 */
export function resolveMaxPosts(
  profile,
  { limit = null, globalMax = DEFAULT_MAX_POSTS_PER_PROFILE } = {},
) {
  const manualLimit = positiveInteger(limit);
  if (manualLimit) return manualLimit;

  const cap = positiveInteger(globalMax) ?? DEFAULT_MAX_POSTS_PER_PROFILE;
  const profileMax = positiveInteger(profile?.maxPosts);

  return profileMax ? Math.min(profileMax, cap) : cap;
}

const UNIT_MS = {
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 30 * 86_400_000,
  year: 365 * 86_400_000,
};

/** Converte uma janela válida ("2 days" ou data ISO, em UTC) em data absoluta. */
export function windowToDate(window, now) {
  const relative = String(window).trim().match(/^(\d+)\s*([a-z]+?)s?$/i);
  if (relative) return new Date(now - Number(relative[1]) * UNIT_MS[relative[2].toLowerCase()]);
  const text = String(window).trim();
  return new Date(/T/i.test(text) && !/Z$/i.test(text) ? `${text}Z` : text);
}
