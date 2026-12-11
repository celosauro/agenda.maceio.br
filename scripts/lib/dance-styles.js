/**
 * Taxonomia e detecção de estilos de dança.
 *
 * A lista canônica vive em `src/data/dance-styles.json`, compartilhada com a
 * SPA. Este módulo concentra a detecção usada na ingestão (parser heurístico e
 * normalização) e a formatação usada na geração das páginas estáticas.
 *
 * Regra editorial: categoria é sempre `DANCA`; estilo é um atributo do evento.
 * O estilo só é gravado quando há evidência no próprio evento — nunca herdado
 * do perfil nem inventado a partir da categoria.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const REGISTRY = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'src/data/dance-styles.json'), 'utf8'),
);

export const DANCE_FAMILIES = REGISTRY.families;
export const DANCE_STYLES = REGISTRY.styles;

export const DANCE_FORMATS = ['BAILE', 'AULA', 'MOSTRA', 'ESPETACULO', 'FESTIVAL'];

export const DANCE_FORMAT_LABELS = {
  BAILE: 'Baile',
  AULA: 'Aula',
  MOSTRA: 'Mostra',
  ESPETACULO: 'Espetáculo',
  FESTIVAL: 'Festival de dança',
};

export const DANCE_FAMILY_BY_KEY = new Map(DANCE_FAMILIES.map((family) => [family.key, family]));
export const DANCE_FAMILY_BY_SLUG = new Map(DANCE_FAMILIES.map((family) => [family.slug, family]));
export const DANCE_STYLE_BY_KEY = new Map(DANCE_STYLES.map((style) => [style.key, style]));
export const DANCE_STYLE_BY_SLUG = new Map(DANCE_STYLES.map((style) => [style.slug, style]));
export const DANCE_STYLE_KEYS = new Set(DANCE_STYLES.map((style) => style.key));

/**
 * Normaliza texto para casar palavras-chave: minúsculas, sem acentos e com
 * pontuação transformada em espaço ("Hip-hop" -> "hip hop").
 */
export function normalizeDanceText(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STYLE_MATCHER = (() => {
  const entries = [];

  for (const style of DANCE_STYLES) {
    for (const alias of [style.label, ...(style.aliases || [])]) {
      const normalized = normalizeDanceText(alias);
      if (!normalized) continue;
      entries.push({ alias: normalized, key: style.key });
    }
  }

  // Aliases mais longos primeiro: "samba de gafieira" vence "samba".
  entries.sort((a, b) => b.alias.length - a.alias.length);

  const alternatives = entries.map((entry) =>
    entry.alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  );
  const byAlias = new Map(entries.map((entry) => [entry.alias, entry.key]));

  return {
    pattern: new RegExp(`\\b(${alternatives.join('|')})\\b`, 'g'),
    byAlias,
  };
})();

/**
 * Detecta os estilos de dança citados em um texto. Retorna chaves do registro,
 * na ordem canônica. Texto vazio ou sem nome de dança retorna `[]`.
 */
export function detectDanceStyles(value = '') {
  const text = normalizeDanceText(value);
  if (!text) return [];

  const found = new Set();
  for (const match of text.matchAll(STYLE_MATCHER.pattern)) {
    const key = STYLE_MATCHER.byAlias.get(match[1]);
    if (key) found.add(key);
  }

  return DANCE_STYLES.filter((style) => found.has(style.key)).map((style) => style.key);
}

/**
 * Filtra, deduplica e ordena estilos informados por uma fonte externa (Gemini
 * ou curadoria). Entradas desconhecidas são descartadas.
 */
export function normalizeDanceStyles(values) {
  const list = Array.isArray(values) ? values : [];
  const found = new Set(
    list
      .map((value) => String(value || '').trim().toUpperCase().replace(/[\s-]+/g, '_'))
      .filter((value) => DANCE_STYLE_KEYS.has(value)),
  );

  return DANCE_STYLES.filter((style) => found.has(style.key)).map((style) => style.key);
}

const FORMAT_RULES = [
  ['BAILE', /\b(baile|social|pista de danca|balada|danceteria)\b/],
  ['AULA', /\b(aulao|aula|aulas|workshop|oficina|imersao|curso)\b/],
  ['ESPETACULO', /\b(espetaculo|apresentacao|performance|recital)\b/],
  ['MOSTRA', /\b(mostra)\b/],
  ['FESTIVAL', /\b(festival)\b/],
];

/**
 * Detecta o formato principal do evento de dança. Retorna `null` quando não há
 * sinal suficiente — não presumimos "baile" para qualquer evento de dança.
 */
export function detectDanceFormat(value = '') {
  const text = normalizeDanceText(value);
  if (!text) return null;

  for (const [format, pattern] of FORMAT_RULES) {
    if (pattern.test(text)) return format;
  }

  return null;
}

export function normalizeDanceFormat(value) {
  const key = String(value || '').trim().toUpperCase();
  return DANCE_FORMATS.includes(key) ? key : null;
}

/**
 * Evidência de dança no texto. Nome de ritmo ou a palavra "dança" sozinhos não
 * bastam: é preciso um contexto explícito de dança (aula, baile, mostra,
 * espetáculo, festival, dançar…) para não transformar "Forró do Mercado"
 * (show) ou "A Dança dos Signos" (show musical) em Dança.
 */
export function hasDanceEvidence(value = '') {
  const text = normalizeDanceText(value);
  if (!text) return false;

  // Só as formas de "dança" no português: `\bdanc` sozinho casaria com nomes de
  // música em inglês ("Tiny Dancer"), o que transformava show em Dança.
  const danceWord =
    /\bdanca\b|\bdancas\b|\bdancar\b|\bdancando\b|\bdancante\b|\bdancinha\b/.test(text) ||
    /\bballet\b|\bbale\b/.test(text);
  const danceVerb = /\bdancar\b|\bdancando\b/.test(text);
  // Contexto que classifica um ritmo como dança mesmo sem a palavra "dança":
  // festival sozinho não basta ("festival de forró" é música, não dança).
  const danceStyleContext =
    /\b(aula|aulas|aulao|workshop|oficina|imersao|curso|baile|bailes|social|pista|mostra|espetaculo|apresentacao|danceteria|balada|ritmos?|danca de salao)\b/.test(
      text,
    );
  const danceContext = danceStyleContext || /\bfestival\b/.test(text);

  if (danceVerb) return true;
  if (danceWord && danceContext) return true;

  return detectDanceStyles(text).length > 0 && danceStyleContext;
}

export function danceStylePath(key) {
  return danceStyleByKey(key) ? `/categorias/danca/${danceStyleByKey(key).slug}/` : '/categorias/danca/';
}

export function danceStyleByKey(key) {
  return DANCE_STYLE_BY_KEY.get(String(key || '').toUpperCase()) ?? null;
}

/** Família do estilo (`SALAO`, `PALCO`, `URBANA`, `POPULAR`) ou `null`. */
export function danceFamilyOf(key) {
  return danceStyleByKey(key)?.family ?? null;
}

export function danceStyleLabel(key) {
  return danceStyleByKey(key)?.label ?? null;
}

/** Categoria musical associada ao estilo (ex.: FORRO -> FORRO). */
export function musicCategoryForDanceStyle(key) {
  return danceStyleByKey(key)?.musicCategory ?? null;
}

/** Estilo de dança correspondente a uma categoria musical de topo. */
export function danceStyleForMusicCategory(category) {
  const normalized = String(category || '').toUpperCase();
  if (!normalized) return null;
  return DANCE_STYLES.find((style) => style.musicCategory === normalized) ?? null;
}
