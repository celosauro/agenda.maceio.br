/** Fila “Para revisar”: o que a coleta costuma errar e a pessoa consegue corrigir. */

const MAX_TITLE_LENGTH = 70;
const CITY_WORDS = new Set(['maceio', 'al', 'alagoas', 'brasil', 'brazil']);

/** Título que parece pedaço de legenda, e não nome de evento. */
export function isPoorTitle(title) {
  const text = String(title ?? '').trim();
  return text === '' || /^\p{Ll}/u.test(text) || text.length > MAX_TITLE_LENGTH || text.includes('!!');
}

/** Endereço vazio ou que só diz a cidade. */
export function isGenericAddress(address) {
  return String(address ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .every((word) => word === '' || CITY_WORDS.has(word));
}

/**
 * Motivos para revisar o evento, do mais grave ao mais leve. Evento passado só
 * entra com ano suspeito. Falta de horário não conta: muitos posts não informam.
 */
export function reviewReasons({ title, address, status, suggestedDate }) {
  if (!status.appears) return [];
  const reasons = [];
  if (suggestedDate) reasons.push('suspicious-year');
  if (reasons.length === 0 && !status.upcoming) return [];
  if (isPoorTitle(title)) reasons.push('poor-title');
  if (isGenericAddress(address)) reasons.push('generic-address');
  return reasons;
}
