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
