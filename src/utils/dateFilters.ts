import type { DateFilter } from '../types/event';

/**
 * Fonte única de verdade do filtro de data: ordem temporal canônica (do mais
 * imediato ao mais abrangente) e rótulos compartilhados pelo card da home,
 * sheet mobile e demais superfícies de UI. As quatro opções seguem a mesma
 * ordem relativa das landing pages de data (`shortLabel` de
 * landing-pages.json).
 */
export const DATE_FILTERS: { value: DateFilter; label: string }[] = [
  { value: 'today', label: 'Hoje' },
  { value: 'weekend', label: 'Fim de semana' },
  { value: 'next-days', label: 'Próximos 7 dias' },
  { value: 'all', label: 'Qualquer data' },
];

/** Filtro padrão da home: janela de 7 dias. */
export const DEFAULT_DATE_FILTER: DateFilter = 'next-days';

/**
 * Normaliza o parâmetro `date` da URL. Links antigos continuam funcionando:
 * - `tomorrow` → `next-days` (amanhã está dentro da janela de 7 dias);
 * - `next-week` e `next-30-days` → `all` (não perder eventos fora da janela).
 * Qualquer valor inválido cai no padrão.
 */
export function resolveDateFilter(value: string | null | undefined): DateFilter {
  switch (value) {
    case 'today':
    case 'weekend':
    case 'next-days':
    case 'all':
      return value;
    case 'tomorrow':
      return 'next-days';
    case 'next-week':
    case 'next-30-days':
      return 'all';
    default:
      return DEFAULT_DATE_FILTER;
  }
}
