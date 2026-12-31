// Enum centralizado de categorias - fácil adicionar/remover
// Usando "as const" para compatibilidade com configuração TypeScript strict
export const EventCategory = {
  SHOW: 'SHOW',
  SAMBA: 'SAMBA',
  PAGODE: 'PAGODE',
  FORRO: 'FORRO',
  TEATRO: 'TEATRO',
  FESTIVAL: 'FESTIVAL',
  STANDUP: 'STANDUP',
  EXPOSICAO: 'EXPOSICAO',
  CINEMA: 'CINEMA',
  DANCA: 'DANCA',
  BARZINHO: 'BARZINHO',
  NATAL: 'NATAL',
  GOSPEL: 'GOSPEL',
} as const;

export type EventCategory = typeof EventCategory[keyof typeof EventCategory];

/**
 * Formato principal de um evento de dança. O estilo vem de
 * `src/data/dance-styles.json`; o formato descreve como o evento acontece.
 */
export type DanceFormat = 'BAILE' | 'AULA' | 'MOSTRA' | 'ESPETACULO' | 'FESTIVAL';

// Configuração de cada categoria com label e cores
// Cores pastel com texto escuro para garantir contraste WCAG AA (4.5:1)
export interface CategoryConfig {
  label: string;
  bgColor: string;
  textColor: string;
  borderColor: string;
  icon: string; // SVG path
}

export const CATEGORY_CONFIG: Record<EventCategory, CategoryConfig> = {
  [EventCategory.SHOW]: {
    label: 'Show',
    bgColor: 'bg-rose-200 dark:bg-rose-900/50',
    textColor: 'text-rose-900 dark:text-rose-100',
    borderColor: 'border-rose-300 dark:border-rose-700',
    icon: 'M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3',
  },
  [EventCategory.SAMBA]: {
    label: 'Samba',
    bgColor: 'bg-emerald-200 dark:bg-emerald-900/50',
    textColor: 'text-emerald-900 dark:text-emerald-100',
    borderColor: 'border-emerald-300 dark:border-emerald-700',
    icon: 'M9 9l10.5-3m0 6.553v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 11-.99-3.467l2.31-.66a2.25 2.25 0 001.632-2.163zm0 0V2.25L9 5.25v10.303m0 0v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 01-.99-3.467l2.31-.66A2.25 2.25 0 009 15.553z',
  },
  [EventCategory.PAGODE]: {
    label: 'Pagode',
    bgColor: 'bg-teal-200 dark:bg-teal-900/50',
    textColor: 'text-teal-900 dark:text-teal-100',
    borderColor: 'border-teal-300 dark:border-teal-700',
    icon: 'M15.362 5.214A8.252 8.252 0 0112 21 8.25 8.25 0 016.038 7.048 8.287 8.287 0 009 9.6a8.983 8.983 0 013.361-6.867 8.21 8.21 0 003 2.48zM12 18a3.75 3.75 0 00.495-7.467 5.99 5.99 0 00-1.925 3.546 5.974 5.974 0 01-2.133-1.001A3.75 3.75 0 0012 18z',
  },
  [EventCategory.FORRO]: {
    label: 'Forró',
    bgColor: 'bg-red-200 dark:bg-red-900/50',
    textColor: 'text-red-900 dark:text-red-100',
    borderColor: 'border-red-300 dark:border-red-700',
    icon: 'M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z',
  },
  [EventCategory.TEATRO]: {
    label: 'Teatro',
    bgColor: 'bg-violet-200 dark:bg-violet-900/50',
    textColor: 'text-violet-900 dark:text-violet-100',
    borderColor: 'border-violet-300 dark:border-violet-700',
    icon: 'M15.182 15.182a4.5 4.5 0 01-6.364 0M21 12a9 9 0 11-18 0 9 9 0 0118 0zM9.75 9.75c0 .414-.168.75-.375.75S9 10.164 9 9.75 9.168 9 9.375 9s.375.336.375.75zm-.375 0h.008v.015h-.008V9.75zm5.625 0c0 .414-.168.75-.375.75s-.375-.336-.375-.75.168-.75.375-.75.375.336.375.75zm-.375 0h.008v.015h-.008V9.75z',
  },

  [EventCategory.FESTIVAL]: {
    label: 'Festival',
    bgColor: 'bg-orange-200 dark:bg-orange-900/50',
    textColor: 'text-orange-900 dark:text-orange-100',
    borderColor: 'border-orange-300 dark:border-orange-700',
    icon: 'M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z',
  },
  [EventCategory.STANDUP]: {
    label: 'Stand-up',
    bgColor: 'bg-yellow-200 dark:bg-yellow-900/50',
    textColor: 'text-yellow-900 dark:text-yellow-100',
    borderColor: 'border-yellow-300 dark:border-yellow-700',
    icon: 'M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z',
  },
  [EventCategory.EXPOSICAO]: {
    label: 'Exposição',
    bgColor: 'bg-indigo-200 dark:bg-indigo-900/50',
    textColor: 'text-indigo-900 dark:text-indigo-100',
    borderColor: 'border-indigo-300 dark:border-indigo-700',
    icon: 'M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z',
  },
  [EventCategory.CINEMA]: {
    label: 'Cinema',
    bgColor: 'bg-slate-200 dark:bg-slate-800',
    textColor: 'text-slate-900 dark:text-slate-100',
    borderColor: 'border-slate-300 dark:border-slate-600',
    icon: 'M3.375 19.5h17.25m-17.25 0a1.125 1.125 0 01-1.125-1.125M3.375 19.5h1.5C5.496 19.5 6 18.996 6 18.375m-3.75 0V5.625m0 12.75v-1.5c0-.621.504-1.125 1.125-1.125m18.375 2.625V5.625m0 12.75c0 .621-.504 1.125-1.125 1.125m1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125m0 3.75h-1.5A1.125 1.125 0 0118 18.375M20.625 4.5H3.375m17.25 0c.621 0 1.125.504 1.125 1.125M20.625 4.5h-1.5C18.504 4.5 18 5.004 18 5.625m3.75 0v1.5c0 .621-.504 1.125-1.125 1.125M3.375 4.5c-.621 0-1.125.504-1.125 1.125M3.375 4.5h1.5C5.496 4.5 6 5.004 6 5.625m-3.75 0v1.5c0 .621.504 1.125 1.125 1.125m0 0h1.5m-1.5 0c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125m1.5-3.75C5.496 8.25 6 7.746 6 7.125v-1.5M4.875 8.25C5.496 8.25 6 8.754 6 9.375v1.5m0-5.25v5.25m0-5.25C6 5.004 6.504 4.5 7.125 4.5h9.75c.621 0 1.125.504 1.125 1.125m1.125 2.625h1.5m-1.5 0A1.125 1.125 0 0118 7.125v-1.5m1.125 2.625c-.621 0-1.125.504-1.125 1.125v1.5m2.625-2.625c.621 0 1.125.504 1.125 1.125v1.5c0 .621-.504 1.125-1.125 1.125M18 5.625v5.25M7.125 12h9.75m-9.75 0A1.125 1.125 0 016 10.875M7.125 12C6.504 12 6 12.504 6 13.125m0-2.25C6 11.496 5.496 12 4.875 12M18 10.875c0 .621-.504 1.125-1.125 1.125M18 10.875c0 .621.504 1.125 1.125 1.125m-2.25 0c.621 0 1.125.504 1.125 1.125m-12 5.25v-5.25m0 5.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125m-12 0v-1.5c0-.621-.504-1.125-1.125-1.125M18 18.375v-5.25m0 5.25v-1.5c0-.621.504-1.125 1.125-1.125M18 13.125v1.5c0 .621.504 1.125 1.125 1.125M18 13.125c0-.621.504-1.125 1.125-1.125M6 13.125v1.5c0 .621-.504 1.125-1.125 1.125M6 13.125C6 12.504 5.496 12 4.875 12m-1.5 0h1.5m-1.5 0c-.621 0-1.125-.504-1.125-1.125v-1.5c0-.621.504-1.125 1.125-1.125m1.5 3.75c-.621 0-1.125-.504-1.125-1.125v-1.5c0-.621.504-1.125 1.125-1.125m0 3.75h1.5',
  },
  [EventCategory.DANCA]: {
    label: 'Dança',
    bgColor: 'bg-fuchsia-200 dark:bg-fuchsia-900/50',
    textColor: 'text-fuchsia-900 dark:text-fuchsia-100',
    borderColor: 'border-fuchsia-300 dark:border-fuchsia-700',
    icon: 'M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z',
  },
  [EventCategory.BARZINHO]: {
    label: 'Barzinho',
    bgColor: 'bg-amber-200 dark:bg-amber-900/50',
    textColor: 'text-amber-900 dark:text-amber-100',
    borderColor: 'border-amber-300 dark:border-amber-700',
    icon: 'M17 11h1a3 3 0 0 1 0 6h-1M9 12v6M13 12v6M14 7.5c-1 0-1.44.5-3 .5s-2-.5-3-.5-1.72.5-2.5.5a2.5 2.5 0 0 1 0-5c.78 0 1.57.5 2.5.5S9.44 2 11 2s2 1.5 3 1.5 1.72-.5 2.5-.5a2.5 2.5 0 0 1 0 5c-.78 0-1.5-.5-2.5-.5ZM5 8v12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8',
  },
  [EventCategory.NATAL]: {
    label: 'Natal',
    bgColor: 'bg-green-200 dark:bg-green-900/50',
    textColor: 'text-green-900 dark:text-green-100',
    borderColor: 'border-green-300 dark:border-green-700',
    icon: 'M21 11.25v8.25a1.5 1.5 0 01-1.5 1.5H5.25a1.5 1.5 0 01-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 109.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1114.625 7.5H12m0 0V21m-8.625-9.75h18c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125h-18c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z',
  },
  [EventCategory.GOSPEL]: {
    label: 'Gospel',
    bgColor: 'bg-sky-200 dark:bg-sky-900/50',
    textColor: 'text-sky-900 dark:text-sky-100',
    borderColor: 'border-sky-300 dark:border-sky-700',
    icon: 'M12 2.25v6M9.75 4.5h4.5M12 8.25l-5.25 4.5v8.25h10.5v-8.25L12 8.25zM6.75 14.25L3 16.5V21h3.75M17.25 14.25L21 16.5V21h-3.75M10.5 21v-3.75a1.5 1.5 0 013 0V21',
  },
};

// Interface do Evento
/** Vínculo de um evento a uma campanha de patrocínio. */
export interface Sponsorship {
  /** Id da campanha; vira `promotion_id` no GA4 e `utm_campaign=patrocinio-<id>`. */
  campaignId: string;
  /** Nome do patrocinador; vira `promotion_name` no GA4. */
  sponsor: string;
  /** Período contratado (YYYY-MM-DD), extremos inclusos. */
  start: string;
  end: string;
}

export interface Event {
  id: string;
  title: string;
  category: EventCategory;
  /**
   * Estilos de dança do evento, como chaves de `src/data/dance-styles.json`
   * (ex.: `FORRO`, `BACHATA`). Só existe para eventos de dança com evidência
   * explícita; nunca é herdado do perfil.
   */
  danceStyles?: string[];
  /** Formato principal do evento de dança (baile, aula, mostra…). */
  danceFormat?: DanceFormat | null;
  thumbnail?: string;
  date: string; // ISO 8601 format: "2026-02-15T19:00:00" ou "2026-02-15"
  time?: string | null;
  description: string;
  /**
   * True quando `description` é um resumo próprio da curadoria
   * (editorial-descriptions.json), não a legenda reproduzida da fonte.
   */
  descriptionEditorial?: boolean;
  /** Texto editorial próprio da curadoria (não copiado da fonte). */
  editorial?: string;
  location: string;
  address: string;
  price: number | null; // null = não informado; 0 = gratuito
  priceNote?: string | null; // "Consulte" ou detalhes de lote
  ticketUrl?: string | null;
  destaque?: 'sim' | 'nao'; // exibir no carrossel de destaque
  /** Campanha patrocinada (src/data/sponsored-campaigns.json). */
  sponsorship?: Sponsorship;
  // Rastreabilidade de origem (Instagram)
  source?: 'instagram';
  sourceType?: 'post' | 'story';
  sourceUsername?: string;
  /** Nome de exibição do perfil do Instagram (ex.: "Simbora Dançar MCZ"). */
  sourceName?: string;
  sourceUrl?: string;
  mediaType?: 'Image' | 'Sidecar' | 'Video' | string;
  /** Slide do carrossel (1-based) de onde o evento foi extraído. */
  sourceSlide?: number | null;
  extraction?: 'heuristic' | 'gemini';
  /**
   * Ids absorvidos pelo dedupe da coleta. A curadoria feita com um deles
   * continua valendo para este evento.
   */
  mergedIds?: string[];
  /**
   * Evento capturado de um post da curadoria (aba `Posts` da planilha).
   * A curadoria confirma que o evento é em Maceió, então o filtro automático
   * de cidade não se aplica.
   */
  cityOverride?: boolean;
}

// Tipo para filtro de data
export type DateFilter = 'all' | 'today' | 'next-days' | 'weekend';
