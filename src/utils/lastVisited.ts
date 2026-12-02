/**
 * Rastreia o último card de evento ativado na lista, para restaurar
 * foco e posição de scroll quando o usuário volta dos detalhes.
 *
 * Usa sessionStorage: sobrevive à navegação SPA e ao histórico,
 * mas morre com a aba — sem estado obsoleto entre sessões.
 */

const STORAGE_KEY = 'agenda:last-visited';

interface LastVisited {
  /** Slug do evento cujo card foi ativado. */
  slug: string;
  /** Scroll vertical no momento do clique (fallback se o slug sumir da lista). */
  scrollY: number;
}

export function saveLastVisited(slug: string): void {
  try {
    const record: LastVisited = { slug, scrollY: window.scrollY };
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Storage indisponível (modo privado restrito): navegação segue normal.
  }
}

export function readLastVisited(): LastVisited | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastVisited>;
    if (typeof parsed.slug !== 'string' || typeof parsed.scrollY !== 'number') return null;
    return { slug: parsed.slug, scrollY: parsed.scrollY };
  } catch {
    return null;
  }
}

export function clearLastVisited(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sem storage: nada a limpar.
  }
}
