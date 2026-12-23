import { carryMergedIds } from './normalize.js';

/**
 * Utilitários para dividir perfis em lotes e mesclar os resultados.
 *
 * O fetch de posts roda em jobs paralelos no GitHub Actions; cada job recebe
 * uma lista de usernames e devolve eventos/cache/imagens parciais que são
 * unidos depois por `merge-chunks.mjs`.
 */

// 25 perfis x 3 posts x US$ 0,0027 = US$ 0,2025 por lote.
// Com max-parallel 2, o pico de memória fica em 2 GB (limite FREE: 16 GB).
export const DEFAULT_CHUNK_SIZE = 25;

/**
 * Divide `items` em grupos de até `size` elementos, preservando a ordem.
 */
export function chunkArray(items, size) {
  if (!Array.isArray(items)) return [];
  if (!Number.isInteger(size) || size < 1) {
    throw new Error('Tamanho do lote precisa ser um inteiro maior que zero.');
  }

  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Normaliza o tamanho do lote vindo de env/CLI, caindo para o padrão quando
 * inválido.
 */
export function resolveChunkSize(value, fallback = DEFAULT_CHUNK_SIZE) {
  const size = Number(value);
  return Number.isInteger(size) && size > 0 ? size : fallback;
}

/**
 * Mescla caches por post; entradas mais novas (dos chunks) sobrescrevem as
 * antigas.
 */
export function mergeCaches(base = {}, updates = []) {
  const merged = { ...base };

  for (const update of updates) {
    if (!update || typeof update !== 'object' || Array.isArray(update)) continue;
    Object.assign(merged, update);
  }

  return merged;
}

const isPending = (entry) => entry?.method === 'pending-gemini';

/**
 * Junta os eventos da base e dos lotes sem repetir posts. Uma colaboração pode
 * ser extraída por dois lotes, com horários ou ordem diferentes: vale um só
 * (curado antes de coletado, resolvido antes de pendente, depois o último). A
 * versão anterior de um post reprocessado sai da base.
 */
export function resolvePostConflicts(baseEvents, baseCache, lots) {
  const rank = (entry) => (isPending(entry) ? 0 : entry?.curated ? 2 : 1);
  const winners = new Map();
  lots.forEach(({ cache }, index) => {
    for (const [id, entry] of Object.entries(cache)) {
      const current = winners.get(id);
      if (!current || rank(entry) >= rank(current.entry)) winners.set(id, { index, entry });
    }
  });

  const stale = new Set();
  for (const [id, { entry }] of winners) {
    if (!isPending(entry)) for (const eventId of baseCache[id]?.eventIds || []) stale.add(eventId);
  }

  const fresh = lots.flatMap(({ events, cache }, index) => {
    const lost = new Set(
      Object.entries(cache)
        .filter(([id]) => winners.get(id).index !== index)
        .flatMap(([, entry]) => entry?.eventIds || []),
    );
    return events.filter((event) => !lost.has(event.id));
  });

  const replaced = baseEvents.filter((event) => stale.has(event.id));
  return {
    events: [
      ...baseEvents.filter((event) => !stale.has(event.id)),
      ...carryMergedIds(replaced, fresh),
    ],
    cache: Object.fromEntries([...winners].map(([id, { entry }]) => [id, entry])),
  };
}

const usd = (value, digits) => `US$ ${value.toFixed(digits).replace('.', ',')}`;
const handles = (usernames) => usernames.map((username) => `@${username}`).join(', ');

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** Resumo da rodada em Markdown, para o log e o resumo do GitHub Actions. */
export function summarizeReports(reports, plan) {
  const done = reports.filter((report) => report.ok);
  const failed = reports.filter((report) => !report.ok);
  const sum = (field) => done.reduce((total, report) => total + (report[field] || 0), 0);
  const lags = done.flatMap((report) => report.lagMinutes || []);
  const retries = done.reduce((total, report) => total + (report.failedUrls?.length || 0), 0);
  const { entered = [], left = [], leftOut = [] } = plan.priorityChanges || {};
  const { priority = [], frequent = null, rounds = [], quotaUsd = null, overBudget = false } = plan.dayPlan || {};

  const lines = [
    `### Rodada ${plan.round || 'manual'}`,
    '',
    `- Perfis lidos: **${done.reduce((total, report) => total + report.usernames.length, 0)}**`,
    `- Posts novos: **${sum('fresh')}** (já conhecidos: ${sum('known')}, detalhados: ${sum('detailed')})`,
    `- Custo estimado: ${usd(sum('costUsd'), 3)}`,
    `- Prioritários hoje: ${priority.length}, em ${rounds.length} rodadas` +
      (quotaUsd === null ? '' : ` (cota de ${usd(quotaUsd, 2)})`),
  ];

  if (frequent) {
    lines.push(`- Lidos duas vezes por dia: ${frequent.length}; os demais, a cada 2 dias`);
  }
  if (overBudget) {
    lines.push('- ⚠️ As leituras básicas passam da cota do dia; reveja o orçamento ou a lista de perfis.');
  }
  if (lags.length > 0) lines.push(`- Atraso mediano: ${median(lags)} min entre o post e a coleta`);
  if (retries > 0) lines.push(`- ⚠️ Tentativas pendentes por falha em post: ${retries}`);
  if (failed.length > 0) {
    lines.push(`- ⚠️ Lotes com falha: ${handles(failed.flatMap((report) => report.usernames))}`);
  }
  if (entered.length > 0) {
    lines.push(
      `- Entraram: ${entered.map(({ username, reason }) => `@${username} (${reason})`).join(', ')}`,
    );
  }
  if (left.length > 0) lines.push(`- Saíram: ${handles(left)}`);
  if (leftOut.length > 0) {
    lines.push(`- ⚠️ Qualificados fora por falta de cota: ${handles(leftOut)}`);
  }

  return `${lines.join('\n')}\n`;
}
