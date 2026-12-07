/**
 * Normaliza texto para busca: minúsculas, sem acentos e com espaços
 * colapsados. Assim "Forró", "forro" e "FORRÓ" são equivalentes.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
