import registry from '../data/dance-styles.json' with { type: 'json' };
import type { Event } from '../types/event';

/**
 * Taxonomia de estilos de dança compartilhada com `scripts/lib/dance-styles.js`.
 * A lista canônica está em `src/data/dance-styles.json`: mantenha os dois
 * lados em sincronia ao adicionar ritmos ou famílias.
 */
export interface DanceFamily {
  key: string;
  label: string;
  slug: string;
  title: string;
  description: string;
  intro: string;
}

export interface DanceStyle {
  key: string;
  label: string;
  slug: string;
  family: string;
  /**
   * Categoria musical de topo equivalente a este estilo (ex.: FORRO, SAMBA).
   * Usado apenas para cross-links entre Dança e as categorias de ritmo; não
   * altera a categoria do evento.
   */
  musicCategory?: string;
  aliases?: string[];
  title: string;
  description: string;
  intro: string;
}

export const DANCE_FAMILIES = registry.families as DanceFamily[];
export const DANCE_STYLES = registry.styles as DanceStyle[];

export const DANCE_STYLE_BY_KEY = new Map(DANCE_STYLES.map((style) => [style.key, style]));
export const DANCE_STYLE_BY_SLUG = new Map(DANCE_STYLES.map((style) => [style.slug, style]));
export const DANCE_FAMILY_BY_KEY = new Map(DANCE_FAMILIES.map((family) => [family.key, family]));
export const DANCE_FAMILY_BY_SLUG = new Map(DANCE_FAMILIES.map((family) => [family.slug, family]));

export const DANCE_FORMAT_LABELS: Record<string, string> = {
  BAILE: 'Baile',
  AULA: 'Aula',
  MOSTRA: 'Mostra',
  ESPETACULO: 'Espetáculo',
  FESTIVAL: 'Festival de dança',
};

export function getDanceStyle(key?: string | null): DanceStyle | undefined {
  return key ? DANCE_STYLE_BY_KEY.get(key) : undefined;
}

export function getDanceFamily(key?: string | null): DanceFamily | undefined {
  return key ? DANCE_FAMILY_BY_KEY.get(key) : undefined;
}

export function danceStylePath(key: string): string {
  const style = getDanceStyle(key);
  return style ? `/categorias/danca/${style.slug}/` : '/categorias/danca/';
}

export function danceFamilyPath(key: string): string {
  const family = getDanceFamily(key);
  return family ? `/categorias/danca/${family.slug}/` : '/categorias/danca/';
}

/** Caminho público de um valor de filtro (estilo ou família). */
export function danceFilterPath(value: string): string {
  return getDanceStyle(value) ? danceStylePath(value) : danceFamilyPath(value);
}

export function danceStyleLabel(key: string): string {
  return getDanceStyle(key)?.label ?? key;
}

/** Categoria musical associada ao estilo (ex.: FORRO -> FORRO). */
export function musicCategoryForDanceStyle(key?: string | null): string | undefined {
  return getDanceStyle(key)?.musicCategory;
}

/** Estilo de dança correspondente a uma categoria musical de topo. */
export function danceStyleForMusicCategory(
  category?: string | null,
): DanceStyle | undefined {
  if (!category) return undefined;
  return DANCE_STYLES.find((style) => style.musicCategory === category);
}

/**
 * Um evento corresponde à seleção quando possui ao menos um dos estilos
 * escolhidos ou um estilo pertencente a uma das famílias escolhidas.
 */
export function eventMatchesDanceSelection(
  event: Event,
  selected: readonly string[],
): boolean {
  if (selected.length === 0) return true;

  const styles = event.danceStyles ?? [];
  if (styles.length === 0) return false;

  return styles.some((key) => {
    if (selected.includes(key)) return true;
    const family = getDanceStyle(key)?.family;
    return family ? selected.includes(family) : false;
  });
}
