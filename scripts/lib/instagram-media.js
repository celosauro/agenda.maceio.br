/**
 * Mídias de um post do Instagram.
 *
 * O actor da Apify devolve carrosséis (`type: "Sidecar"`) com a capa em
 * `displayUrl`, a lista ordenada em `images` e cada slide detalhado em
 * `childPosts`. Analisar apenas a capa faz o pipeline perder a programação
 * que costuma estar nos slides seguintes.
 */

export const DEFAULT_MAX_CAROUSEL_IMAGES = 10;

function isHttpUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}

function normalizeLimit(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : DEFAULT_MAX_CAROUSEL_IMAGES;
}

/**
 * Lista os slides de um post na ordem de exibição.
 *
 * `childPosts` é a fonte preferida porque preserva o tipo de cada slide
 * (imagem ou vídeo). Quando ele não existe, usa `images`; por último, cai para
 * `displayUrl`/`thumbnailUrl` de posts simples.
 *
 * Retorna `[{ index, url, mediaType, mediaId }]` com `index` começando em 1.
 */
export function collectMediaSlides(item, { maxImages = DEFAULT_MAX_CAROUSEL_IMAGES } = {}) {
  if (!item) return [];

  const limit = normalizeLimit(maxImages);
  const raw = [];

  if (Array.isArray(item.childPosts) && item.childPosts.length > 0) {
    for (const child of item.childPosts) {
      const url = child?.displayUrl || child?.thumbnailUrl || child?.url || null;
      if (!isHttpUrl(url)) continue;

      raw.push({
        url,
        mediaType: child?.type || null,
        mediaId: child?.id || null,
      });
    }
  }

  // `images` é o fallback quando o actor não devolveu `childPosts` (ou quando
  // nenhum child tinha URL utilizável).
  if (raw.length === 0 && Array.isArray(item.images) && item.images.length > 0) {
    for (const url of item.images) {
      raw.push({ url, mediaType: null, mediaId: null });
    }
  }

  if (raw.length === 0) {
    raw.push({
      url: item.displayUrl || item.thumbnailUrl || null,
      mediaType: item.type || null,
      mediaId: item.id || null,
    });
  }

  const seen = new Set();
  const slides = [];

  for (const candidate of raw) {
    if (!isHttpUrl(candidate.url) || seen.has(candidate.url)) continue;

    seen.add(candidate.url);
    slides.push({
      index: slides.length + 1,
      url: candidate.url,
      mediaType: candidate.mediaType,
      mediaId: candidate.mediaId,
    });

    if (slides.length >= limit) break;
  }

  return slides;
}

/**
 * `true` quando o post tem mais de um slide utilizável.
 */
export function isCarousel(item, options = {}) {
  return collectMediaSlides(item, options).length > 1;
}
