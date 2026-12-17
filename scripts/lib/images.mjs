/**
 * Convenções das imagens responsivas de eventos.
 *
 * O pipeline (`scripts/build/optimize-images.mjs`) gera, para cada flyer em
 * `/images/instagram/`, variantes WebP com largura fixa no nome:
 *
 *   foto.jpg → foto-320.webp, foto-640.webp, foto-960.webp, foto-1200.webp
 *
 * A largura no nome é o descritor usado no `srcset`. Quando o original é menor
 * que a variante, o arquivo mantém a largura original (sem ampliar), mas o
 * descritor continua sendo o do slot — o navegador só o escolhe quando precisa
 * daquele tamanho, e o fallback JPEG cobre o restante.
 *
 * A SPA replica essas funções em `src/utils/responsiveImage.ts`; mantenha as
 * duas em sincronia.
 */
export const RESPONSIVE_IMAGE_WIDTHS = [320, 640, 960, 1200];

const INSTAGRAM_IMAGE_RE = /^\/images\/instagram\/[^/]+\.(?:jpe?g|png|webp)$/i;
const EXTENSION_RE = /\.(?:jpe?g|png|webp)$/i;

/** A imagem é um flyer de evento elegível a variantes responsivas? */
export function isResponsiveImage(src) {
  return typeof src === 'string' && INSTAGRAM_IMAGE_RE.test(src);
}

/** Caminho da variante WebP de uma largura. */
export function responsiveVariantPath(src, width) {
  if (!isResponsiveImage(src)) return null;
  return `${src.replace(EXTENSION_RE, '')}-${width}.webp`;
}

/** `srcset` WebP com as quatro larguras publicadas para o flyer. */
export function responsiveSrcSet(src) {
  if (!isResponsiveImage(src)) return null;

  return RESPONSIVE_IMAGE_WIDTHS.map(
    (width) => `${responsiveVariantPath(src, width)} ${width}w`,
  ).join(', ');
}

/** Variante usada como `href` de fallback no preload responsivo. */
export function responsivePreloadHref(src) {
  return responsiveVariantPath(src, 640);
}
