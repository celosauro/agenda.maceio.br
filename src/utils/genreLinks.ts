import type { EventCategory } from '../types/event';
import type { PublishedDancePages } from './dancePages';
import {
  danceFamilyPath,
  danceStyleForMusicCategory,
  danceStylePath,
  getDanceFamily,
  getDanceStyle,
} from './danceStyles';
import { LANDING_PAGES } from './landingPages';

export interface RelatedLink {
  label: string;
  to: string;
}

export interface RelatedLinksBlock {
  intro: string;
  links: RelatedLink[];
}

const MUSIC_CATEGORY_LABELS: Record<string, string> = {
  SAMBA: 'Samba',
  PAGODE: 'Pagode',
  FORRO: 'Forró',
};

const COPY: Record<string, { dance: string; shows: string }> = {
  FORRO: { dance: 'aulas e bailes de forró', shows: 'Shows e noites de forró' },
  SAMBA: { dance: 'rodas e aulas de samba', shows: 'Shows e rodas de samba' },
};

const DANCE_PATH = '/categorias/danca/';

function categoryPage(category: string) {
  return LANDING_PAGES.categories.find((page) => page.key === category);
}

/**
 * Link de uma categoria de ritmo para o recorte de dança correspondente.
 * Prefere o estilo, depois a família e, por fim, a agenda de Dança — sempre
 * respeitando a regra de publicação das páginas de dança (2+ eventos futuros).
 */
export function danceLinkForCategory(
  category: EventCategory,
  published: PublishedDancePages,
): RelatedLinksBlock | null {
  const style = danceStyleForMusicCategory(category);
  if (!style) return null;

  const copy = COPY[category] ?? { dance: 'aulas e bailes', shows: 'Shows' };
  const intro = `Também há ${copy.dance} na agenda de Dança.`;

  if (published.styleKeys.has(style.key)) {
    return {
      intro,
      links: [{ label: `Dança › ${style.label}`, to: danceStylePath(style.key) }],
    };
  }

  const family = getDanceFamily(style.family);
  if (family && published.familyKeys.has(family.key)) {
    return {
      intro,
      links: [{ label: family.label, to: danceFamilyPath(family.key) }],
    };
  }

  return {
    intro: 'Também há aulas e bailes na agenda de Dança.',
    links: [{ label: 'Agenda de dança', to: DANCE_PATH }],
  };
}

/** Link inverso: da página de um estilo de dança para a categoria de ritmo. */
export function musicLinkForDanceStyle(styleKey: string): RelatedLinksBlock | null {
  const style = getDanceStyle(styleKey);
  const category = style?.musicCategory;
  if (!style || !category) return null;

  const page = categoryPage(category);
  if (!page) return null;

  const label = MUSIC_CATEGORY_LABELS[category] ?? page.h1;
  const copy = COPY[category] ?? { dance: 'aulas e bailes', shows: 'Shows' };

  return {
    intro: `${copy.shows} estão na categoria ${label}.`,
    links: [{ label: page.h1, to: page.path }],
  };
}

/** Atalhos do hub de Dança para as categorias de ritmo musical. */
export function danceHubLinks(): RelatedLinksBlock {
  const keys = ['SAMBA', 'PAGODE', 'FORRO'];

  return {
    intro: 'Procurando shows? Veja as categorias de ritmo:',
    links: keys
      .map((key) => categoryPage(key))
      .filter((page): page is NonNullable<typeof page> => Boolean(page))
      .map((page) => ({
        label: MUSIC_CATEGORY_LABELS[page.key] ?? page.h1,
        to: page.path,
      })),
  };
}
