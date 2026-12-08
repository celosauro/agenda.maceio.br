/**
 * Classificação de posts e perfis do Instagram.
 *
 * O parser heurístico continua sendo a primeira opção para posts simples. Já
 * perfis de teatros, museus, festivais e outras instituições culturais podem
 * publicar a programação inteira em um carrossel, sem data na legenda. Nesses
 * casos o Gemini precisa analisar todos os slides.
 */

export const CULTURAL_CATEGORIES = new Set([
  'TEATRO',
  'FESTIVAL',
  'EXPOSICAO',
  'CINEMA',
  'DANCA',
]);

// "Programação", "agenda", "temporada", "baile" etc. indicam que o post pode
// listar vários eventos, mesmo quando a legenda não traz uma data explícita.
// Termos de dança também entram: perfis de baile costumam publicar a agenda em
// carrossel, e o Gemini lê os slides com mais precisão que o parser.
const PROGRAMMING_RE =
  /\b(programacao|agenda|temporada|grade|calendario|atracoes|mostra|festival|exposicao|espetaculo|sessao|confira|divulgacao|danca|dancar|baile|aulao)\b/;

function normalizeText(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Um perfil é cultural quando a flag explícita `culturalVenue` está ligada ou,
 * na ausência dela, quando a categoria é uma das categorias culturais.
 */
export function isCulturalVenue(profile = {}) {
  if (typeof profile?.culturalVenue === 'boolean') return profile.culturalVenue;

  if (typeof profile?.culturalVenue === 'string') {
    return profile.culturalVenue.trim().toLowerCase() === 'true';
  }

  return CULTURAL_CATEGORIES.has(String(profile?.category || '').toUpperCase());
}

/**
 * Detecta sinais de programação na legenda.
 */
export function hasProgrammingSignal(caption = '') {
  return PROGRAMMING_RE.test(normalizeText(caption));
}

/**
 * Decide como um post deve ser processado.
 *
 * - `heuristic`: o parser já encontrou um evento em post simples.
 * - `gemini`: precisa analisar legenda e slides (programação cultural,
 *   carrossel ou legenda sem data/título).
 * - `skip`: não há sinal de evento.
 *
 * Para perfis culturais, carrosséis e posts com sinal de programação vão
 * sempre para o Gemini, mesmo que o parser heurístico tenha encontrado algo.
 */
export function classifyPost({ profile = {}, item = {}, heuristic = {}, slideCount = 1 } = {}) {
  const culturalVenue = isCulturalVenue(profile);
  const isCarouselPost = Number(slideCount) > 1;
  const programmingPost = isCarouselPost || hasProgrammingSignal(item?.caption || '');

  if (culturalVenue && programmingPost) {
    return {
      method: 'gemini',
      classification: 'cultural-program',
      culturalVenue,
      reason: 'cultural-program',
    };
  }

  if (Array.isArray(heuristic.events) && heuristic.events.length > 0) {
    return {
      method: 'heuristic',
      classification: 'heuristic',
      culturalVenue,
      reason: null,
    };
  }

  if (heuristic.needsGemini) {
    return {
      method: 'gemini',
      classification: culturalVenue ? 'cultural' : 'gemini',
      culturalVenue,
      reason: heuristic.reason || null,
    };
  }

  return {
    method: 'skip',
    classification: culturalVenue ? 'cultural' : 'non-event',
    culturalVenue,
    reason: heuristic.reason || 'no-event-signal',
  };
}
