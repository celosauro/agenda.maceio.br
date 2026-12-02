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
  /**
   * Query string da lista no momento do clique. A restauração só acontece
   * quando a volta cai na mesma lista (mesmos filtros), não em um atalho.
   * Vem do evento (não de `window.location`): o Link do React Router já
   * empurrou a URL do detalhe quando o clique chega ao card.
   */
  search: string;
}

export function saveLastVisited(slug: string, search: string): void {
  try {
    const record: LastVisited = {
      slug,
      scrollY: window.scrollY,
      search,
    };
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
    return {
      slug: parsed.slug,
      scrollY: parsed.scrollY,
      // Registros antigos (antes de `search`) equivalem à lista sem filtros.
      search: typeof parsed.search === 'string' ? parsed.search : '',
    };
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
