import landingPages from '../data/landing-pages.json';
import type { EventCategory } from '../types/event';

export interface LandingPageCopy {
  key: string;
  slug: string;
  path: string;
  shortLabel?: string;
  h1: string;
  title: string;
  description: string;
  intro: string;
  /** Título da lista de eventos (H2) quando difere do H1 da página. */
  listHeading?: string;
}

export const LANDING_PAGES = landingPages as {
  categories: LandingPageCopy[];
  dates: LandingPageCopy[];
};

const categoryByKey = new Map(
  LANDING_PAGES.categories.map((page) => [page.key, page]),
);

const dateByKey = new Map(LANDING_PAGES.dates.map((page) => [page.key, page]));

export function getCategoryPage(category: EventCategory): LandingPageCopy | undefined {
  return categoryByKey.get(category);
}

export function categoryPath(category: EventCategory): string {
  return getCategoryPage(category)?.path ?? '/eventos/';
}

export function getDatePage(key: string): LandingPageCopy | undefined {
  return dateByKey.get(key);
}

export function datePath(key: string): string {
  return getDatePage(key)?.path ?? '/eventos/';
}
