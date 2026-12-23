/**
 * Sincronização de perfis do Instagram.
 *
 * Funções puras usadas pelo orquestrador para transformar a lista de URLs em
 * configuração monitorada, preservando ajustes manuais.
 */
import { CULTURAL_CATEGORIES } from './classification.js';

export const MAX_PROFILES = 250;
export const MAX_NEW_PER_RUN = 10;

const EMOJI_RE =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu;

const ADDRESS_LINE_RE =
  /(?:^|\s)(?:r\.|rua|av\.?|avenida|al\.?|alameda|rod\.?|rodovia|trav\.?|travessa|praça|praca|estrada|marginal)(?=\s|,|$)/i;

// Nomes/bios que indicam espaço cultural mesmo quando a categoria inferida é
// SHOW (ex.: "Centro Cultural", "Museu", "Orquestra Filarmônica").
const CULTURAL_VENUE_RE =
  /\b(teatro|theatre|theater|museu|museum|galeria|gallery|centro cultural|espaco cultural|auditorio|orquestra|filarmonica|exposicao|exhibition|festival)\b/;

const CATEGORY_RULES = [
  // Antes de Festival e das genéricas. "Ministério" sozinho é órgão público, e
  // "em frente à igreja" é endereço de bar.
  [
    /\b(?:gospel|worship|church|paroquia|arquidiocese|renovacao carismatica|assembleia de deus|ministerio de (?:louvor|adoracao)|comunidade (?:catolica|evangelica|crista)|musica (?:catolica|crista)|evento (?:catolico|evangelico|cristao)|luau com cristo)\b|(?<!\b(?:praca|rua|largo|travessa|frente|lado|perto|proximo|atras) (?:a|da|ao) )\bigreja\b/,
    'GOSPEL',
  ],
  [/\bstand[- ]?up\b|\bcomedy\b|\bcomedia\b|\bhumor\b/, 'STANDUP'],
  [/\bteatro\b|\btheater\b|\btheatre\b|\bpeca\b|\bespetaculo\b/, 'TEATRO'],
  [/\bcinema\b|\bmovie\b|\bfilm\b|\bfilme\b/, 'CINEMA'],
  // Ritmo + contexto de dança no perfil ("Bailes de Forró", "Aulas de Samba"
  // etc.) indica espaço de dança. O perfil guarda apenas `DANCA`; o estilo é
  // sempre extraído do evento, nunca do perfil.
  [
    /\b(aula|aulas|aulao|baile|bailes|social|danca|dancas|dancar|pista)\b[\s\S]*\b(forro|samba|bachata|salsa|zouk|kizomba|tango|bolero|charme|arrocha|soltinho)\b|\b(forro|samba|bachata|salsa|zouk|kizomba|tango|bolero|charme|arrocha|soltinho)\b[\s\S]*\b(aula|aulas|aulao|baile|bailes|social|danca|dancas|dancar|pista)\b/,
    'DANCA',
  ],
  [/\bdanc|\bdance\b|\bbale\b|\bballet\b/, 'DANCA'],
  [/\bmuseu\b|\bmuseum\b|\bgaleria\b|\bgallery\b|\bexposicao\b|\bart gallery\b/, 'EXPOSICAO'],
  [/\bfestival\b/, 'FESTIVAL'],
  [/\bboate\b|\bnight ?club\b|\bbalada\b|\bclubs?\b|\bfesta\b/, 'SHOW'],
  [
    /\brestaurante\b|\brestaurant\b|\bbar\b|\bboteco\b|\bbotequim\b|\bgastrobar\b|\bcervejaria\b|\bpub\b|\bchoperia\b|\bcafe\b|\bhappy hour\b/,
    'BARZINHO',
  ],
  [/\bgovernment\b|\bgoverno\b|\bfundacao\b|\bfoundation\b|\bcultural\b|\bcentro cultural\b/, 'SHOW'],
];

function stripAccents(value = '') {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function cleanName(value = '') {
  return String(value)
    .replace(EMOJI_RE, ' ')
    .replace(/[®™©]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normaliza uma URL, @handle ou username para um username minúsculo.
 */
export function normalizeUsername(value = '') {
  const raw = String(value).trim();
  if (!raw) return '';

  const urlMatch = raw.match(/instagram\.com\/([^/?#\s]+)/i);
  const candidate = urlMatch ? urlMatch[1] : raw.replace(/^@/, '');

  if (!/^[a-z0-9._]{1,30}$/i.test(candidate)) return '';
  return candidate.toLowerCase();
}

/**
 * Lê uma lista markdown com URLs/usuários e devolve usernames únicos.
 */
export function parseProfileUrls(source = '') {
  const usernames = [];
  const ignored = [];

  for (const line of String(source).split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const username = normalizeUsername(trimmed);
    if (!username) {
      ignored.push(trimmed);
      continue;
    }

    if (!usernames.includes(username)) usernames.push(username);
  }

  return { usernames, ignored };
}

/**
 * Infere categoria a partir da categoria de negócio, nome e bio.
 * Retorna { category, needsReview }.
 */
export function inferCategory(details = {}) {
  const text = stripAccents(
    `${details.businessCategoryName || ''} ${details.biography || ''} ${details.fullName || ''}`.toLowerCase(),
  );

  for (const [pattern, category] of CATEGORY_RULES) {
    if (pattern.test(text)) return { category, needsReview: false };
  }

  return { category: 'SHOW', needsReview: true };
}

/**
 * Infere se o perfil é um espaço/instituição cultural. A categoria manda;
 * nome e bio ajudam em perfis classificados como SHOW.
 */
export function inferCulturalVenue(details = {}, category = '') {
  const normalizedCategory = String(category || details.category || '').toUpperCase();
  if (CULTURAL_CATEGORIES.has(normalizedCategory)) return true;

  const text = stripAccents(
    `${details.businessCategoryName || ''} ${details.biography || ''} ${details.fullName || ''}`.toLowerCase(),
  );

  return CULTURAL_VENUE_RE.test(text);
}

/**
 * Extrai um endereço de uma linha da bio. Cai para "Maceió - AL".
 */
export function extractAddress(details = {}) {
  const lines = String(details.biography || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Remove emojis antes de procurar o endereço: "📍Rua X" vira " Rua X".
  const candidate = lines.find((line) => ADDRESS_LINE_RE.test(line.replace(EMOJI_RE, ' ')));
  if (!candidate) return 'Maceió - AL';

  let address = candidate
    .replace(EMOJI_RE, ' ')
    .replace(/[®™©]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—•|:]+/, '')
    .trim();

  if (!address) return 'Maceió - AL';
  if (!/macei[oó]/i.test(address)) address = `${address} - Maceió - AL`;

  return address.slice(0, 160).trim();
}

/**
 * Nome de exibição/locação a partir do nome completo do perfil.
 */
export function inferDisplayName(details = {}, username = '') {
  const cleaned = cleanName(details.fullName || '');
  if (!cleaned) return username;

  const short = cleaned.split(/\s*[|•]\s*/)[0].trim();
  return short || username;
}

/**
 * Defaults de um perfil novo.
 */
export function inferProfileDefaults(details, username) {
  if (!details) {
    return {
      name: username,
      category: 'SHOW',
      needsReview: true,
      culturalVenue: false,
      defaultLocation: username,
      defaultAddress: 'Maceió - AL',
    };
  }

  const name = inferDisplayName(details, username);
  const { category, needsReview } = inferCategory(details);

  return {
    name,
    category,
    needsReview,
    culturalVenue: inferCulturalVenue(details, category),
    defaultLocation: name,
    defaultAddress: extractAddress(details),
  };
}

/**
 * Cria um objeto de perfil no mesmo formato de instagram-profiles.json.
 */
export function createProfile(username, details) {
  const defaults = inferProfileDefaults(details, username);

  const profile = {
    username,
    category: defaults.category,
    name: defaults.name,
    defaultLocation: defaults.defaultLocation,
    defaultAddress: defaults.defaultAddress,
    culturalVenue: defaults.culturalVenue,
    enabled: true,
    scrapeStories: false,
    maxPosts: 3,
    addedAt: new Date().toISOString(),
    autoAdded: true,
  };

  if (defaults.needsReview) profile.needsReview = true;

  return profile;
}

/**
 * Mescla a lista de perfis existente com os novos usernames.
 *
 * Política aditiva: perfis existentes não são removidos. Com `prune`, perfis
 * que não estão mais na lista são apenas desativados.
 */
export function mergeProfiles({
  existing = [],
  detailsByUsername = {},
  sourceUsernames = [],
  options = {},
}) {
  const {
    maxProfiles = MAX_PROFILES,
    maxNewPerRun = MAX_NEW_PER_RUN,
    prune = false,
  } = options;

  const existingMap = new Map();
  for (const profile of existing) {
    const key = normalizeUsername(profile?.username);
    if (key && !existingMap.has(key)) existingMap.set(key, profile);
  }

  const source = [...new Set(sourceUsernames.map((value) => normalizeUsername(value)).filter(Boolean))];
  const sourceSet = new Set(source);
  const detailsMap = new Map(
    Object.entries(detailsByUsername)
      .map(([username, details]) => [normalizeUsername(username), details])
      .filter(([username, details]) => username && details),
  );

  const newUsernames = source.filter((username) => !existingMap.has(username));
  const newToAdd = newUsernames.slice(0, maxNewPerRun);
  const skippedNew = newUsernames.slice(maxNewPerRun);

  const warnings = [];
  const added = [];
  const pruned = [];

  const profiles = existing.map((profile) => {
    const key = normalizeUsername(profile?.username);
    if (prune && key && !sourceSet.has(key) && profile.enabled !== false) {
      pruned.push(key);
      return { ...profile, enabled: false };
    }
    return profile;
  });

  for (const username of newToAdd) {
    const details = detailsMap.get(username);
    if (!details) {
      warnings.push(`@${username}: detalhes não encontrados; usando padrões.`);
    }

    profiles.push(createProfile(username, details));
    added.push(username);
  }

  if (profiles.length > maxProfiles) {
    throw new Error(
      `Limite de ${maxProfiles} perfis excedido (${profiles.length}). ` +
        'Remova perfis da lista ou desative-os em instagram-profiles.json.',
    );
  }

  return { profiles, added, skippedNew, pruned, warnings };
}

/**
 * Mantém um cache de metadados dos perfis, sem URLs de CDN que expiram.
 */
export function mergeMetadata(existing = {}, detailsByUsername = {}, { now = new Date().toISOString() } = {}) {
  const merged = { ...existing };

  for (const [username, details] of Object.entries(detailsByUsername)) {
    const key = normalizeUsername(username);
    if (!key || !details) continue;

    merged[key] = {
      fullName: details.fullName || '',
      biography: details.biography || '',
      followersCount: details.followersCount ?? null,
      followsCount: details.followsCount ?? null,
      postsCount: details.postsCount ?? null,
      verified: Boolean(details.verified),
      private: Boolean(details.private),
      businessCategoryName: details.businessCategoryName || '',
      url: details.url || `https://www.instagram.com/${key}/`,
      lastSyncedAt: now,
    };
  }

  return merged;
}
