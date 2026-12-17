/**
 * Corte de janela de coleta no cliente (PoC builtin).
 *
 * O actor da Apify filtra `onlyPostsNewerThan` no servidor; o endpoint web
 * devolve os ~12 posts mais recentes e o filtro precisa ser local. Este módulo
 * converte a mesma sintaxe de janela já validada por `collection-window.js`
 * ("375 minutes", "7 hours", "2 days" ou data ISO) em uma data de corte.
 *
 * Datas sem hora são interpretadas como meia-noite em America/Maceio
 * (UTC-3, sem horário de verão), coerente com a regra de fuso do projeto.
 */

const MACEIO_UTC_OFFSET_HOURS = 3;

const UNIT_MS = {
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 604_800_000,
  // Aproximações calendáricas do actor: mês = 30 dias, ano = 365 dias.
  month: 2_592_000_000,
  year: 31_536_000_000,
};

const RELATIVE_RE = /^(\d+)\s*(minute|hour|day|week|month|year)s?$/i;
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Converte a janela em data de corte (Date). Janela inválida lança erro —
 * a validação formal continua em `resolveCollectionWindow`.
 */
export function windowToCutoffDate(windowValue, { now = Date.now() } = {}) {
  const value = String(windowValue ?? '').trim();

  const relative = value.match(RELATIVE_RE);
  if (relative) {
    const amount = Number(relative[1]);
    const unitMs = UNIT_MS[relative[2].toLowerCase()];
    return new Date(now - amount * unitMs);
  }

  const dateOnly = value.match(DATE_ONLY_RE);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    // Meia-noite em Maceió = 03:00 UTC.
    return new Date(
      Date.UTC(Number(year), Number(month) - 1, Number(day), MACEIO_UTC_OFFSET_HOURS),
    );
  }

  const parsed = Date.parse(value);
  if (Number.isFinite(parsed)) {
    // ISO sem fuso explícito: Date.parse assume UTC; mantemos esse contrato.
    return new Date(parsed);
  }

  throw new Error(`Janela de coleta inválida para corte local: "${value}".`);
}

/**
 * Filtra itens (formato Apify) pelo timestamp >= corte. Itens sem timestamp
 * válido são descartados: sem data não há como garantir a janela.
 */
export function filterItemsByWindow(items, cutoffDate) {
  const cutoffMs = cutoffDate instanceof Date ? cutoffDate.getTime() : Number(cutoffDate);
  if (!Number.isFinite(cutoffMs)) return [];

  return items.filter((item) => {
    const time = Date.parse(item?.timestamp || '');
    return Number.isFinite(time) && time >= cutoffMs;
  });
}
