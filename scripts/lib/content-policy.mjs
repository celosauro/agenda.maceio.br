/**
 * Regras de qualidade de conteúdo das páginas de evento (indexação, anúncio e
 * prazo de permanência). Espelhado em src/utils/contentPolicy.ts; o teste
 * scripts/tests/app/test-content-policy.mjs roda os mesmos casos nas duas cópias.
 */

/** Dias que a página de um evento encerrado continua no ar antes do redirect. */
export const PAST_EVENT_GRACE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

// Palavras de chamada de divulgação. Um título feito só delas não diz qual é o
// evento ("É HOJE", "Últimos ingressos").
const FILLER_WORDS = new Set(
  (
    'a agora amanha chegou da de dia do domingo e eh feira grande hj hoje ' +
    'ingresso ingressos ja na neste nesta no o os as quarta quinta sabado ' +
    'segunda sexta sextou tem terca ultimas ultimos ultimo vem'
  ).split(' '),
);

function dayNumber(value) {
  const [year, month, day] = String(value || '')
    .slice(0, 10)
    .split('-')
    .map(Number);
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

/** `today` no formato YYYY-MM-DD, já no fuso de Maceió. */
export function isExpiredEvent(event, today) {
  return dayNumber(today) - dayNumber(event.date) > PAST_EVENT_GRACE_DAYS;
}

export function isGenericTitle(title) {
  const words = String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    // Letras esticadas ("HOJEEEE") contam como a palavra normal.
    .replace(/([a-z])\1{2,}/g, '$1')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

  return words.every((word) => FILLER_WORDS.has(word));
}

/**
 * Vale para anúncio, indexação e sitemap: evento vigente, com texto escrito
 * pela curadoria (não só a legenda do Instagram) e título que o identifica.
 */
export function isAdEligibleEvent(event, isPast) {
  if (isPast || isGenericTitle(event.title)) return false;
  return Boolean(event.descriptionEditorial || event.editorial);
}
