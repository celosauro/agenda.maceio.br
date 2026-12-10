/**
 * Cross-links entre as categorias de ritmo (Samba, Pagode e Forró) e o recorte
 * de Dança. Espelha `src/utils/genreLinks.ts`; a SPA e o HTML estático precisam
 * oferecer os mesmos caminhos, sempre respeitando a regra de publicação das
 * páginas de dança.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DANCE_FAMILIES,
  DANCE_STYLES,
  DANCE_STYLE_BY_KEY,
} from './dance-styles.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const LANDING_PAGES = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/landing-pages.json'), 'utf8'),
);

const CATEGORY_PAGE_BY_KEY = new Map(
  LANDING_PAGES.categories.map((page) => [page.key, page]),
);

export const MIN_DANCE_PAGE_EVENTS = 2;

const MUSIC_CATEGORY_LABELS = {
  SAMBA: 'Samba',
  PAGODE: 'Pagode',
  FORRO: 'Forró',
};

const COPY = {
  FORRO: { dance: 'aulas e bailes de forró', shows: 'Shows e noites de forró' },
  SAMBA: { dance: 'rodas e aulas de samba', shows: 'Shows e rodas de samba' },
};

const DANCE_PATH = '/categorias/danca/';

function danceStylePath(style) {
  return `/categorias/danca/${style.slug}/`;
}

function danceFamilyPath(family) {
  return `/categorias/danca/${family.slug}/`;
}

/**
 * Conta estilos e famílias de dança. Passe apenas eventos futuros: a regra de
 * publicação é a mesma usada pelo gerador de páginas.
 */
export function dancePageKeys(events) {
  const styleCounts = new Map();
  const familyCounts = new Map();

  for (const event of events) {
    if (event.category !== 'DANCA') continue;

    const families = new Set();

    for (const key of new Set(event.danceStyles ?? [])) {
      styleCounts.set(key, (styleCounts.get(key) ?? 0) + 1);
      const family = DANCE_STYLE_BY_KEY.get(key)?.family;
      if (family) families.add(family);
    }

    for (const family of families) {
      familyCounts.set(family, (familyCounts.get(family) ?? 0) + 1);
    }
  }

  return {
    styleKeys: new Set(
      [...styleCounts.entries()]
        .filter(([, count]) => count >= MIN_DANCE_PAGE_EVENTS)
        .map(([key]) => key),
    ),
    familyKeys: new Set(
      [...familyCounts.entries()]
        .filter(([, count]) => count >= MIN_DANCE_PAGE_EVENTS)
        .map(([key]) => key),
    ),
  };
}

/**
 * Link de Samba/Forró para a dança: estilo -> família -> agenda de Dança.
 * Pagode não tem estilo equivalente e retorna `null`.
 */
export function genreDanceBlock(categoryKey, published) {
  const style = DANCE_STYLES.find((item) => item.musicCategory === categoryKey);
  if (!style) return null;

  const copy = COPY[categoryKey] ?? { dance: 'aulas e bailes', shows: 'Shows' };
  const intro = `Também há ${copy.dance} na agenda de Dança.`;

  if (published.styleKeys.has(style.key)) {
    return {
      intro,
      links: [{ label: `Dança › ${style.label}`, path: danceStylePath(style) }],
    };
  }

  const family = DANCE_FAMILIES.find((item) => item.key === style.family);
  if (family && published.familyKeys.has(family.key)) {
    return {
      intro,
      links: [{ label: family.label, path: danceFamilyPath(family) }],
    };
  }

  return {
    intro: 'Também há aulas e bailes na agenda de Dança.',
    links: [{ label: 'Agenda de dança', path: DANCE_PATH }],
  };
}

/** Link inverso: da página de um estilo de dança para a categoria de ritmo. */
export function danceGenreBlock(styleKey) {
  const style = DANCE_STYLE_BY_KEY.get(styleKey);
  const category = style?.musicCategory;
  if (!style || !category) return null;

  const page = CATEGORY_PAGE_BY_KEY.get(category);
  if (!page) return null;

  const label = MUSIC_CATEGORY_LABELS[category] ?? page.h1;
  const copy = COPY[category] ?? { dance: 'aulas e bailes', shows: 'Shows' };

  return {
    intro: `${copy.shows} estão na categoria ${label}.`,
    links: [{ label: page.h1, path: page.path }],
  };
}

/** Atalhos do hub de Dança para as categorias de ritmo musical. */
export function danceHubBlock() {
  const keys = ['SAMBA', 'PAGODE', 'FORRO'];

  return {
    intro: 'Procurando shows? Veja as categorias de ritmo:',
    links: keys
      .map((key) => CATEGORY_PAGE_BY_KEY.get(key))
      .filter(Boolean)
      .map((page) => ({
        label: MUSIC_CATEGORY_LABELS[page.key] ?? page.h1,
        path: page.path,
      })),
  };
}
