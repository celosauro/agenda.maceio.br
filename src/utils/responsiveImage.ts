/**
 * Convenções das imagens responsivas de eventos (espelho do navegador).
 *
 * O build gera, para cada flyer em `/images/instagram/`, variantes WebP
 * `<nome>-320.webp`, `<nome>-640.webp`, `<nome>-960.webp` e `<nome>-1200.webp`.
 * O pipeline equivalente fica em `scripts/lib/images.mjs`; mantenha as regras
 * em sincronia (nomes, larguras e elegibilidade).
 */
export const RESPONSIVE_IMAGE_WIDTHS = [320, 640, 960, 1200] as const;

const INSTAGRAM_IMAGE_RE = /^\/images\/instagram\/[^/]+\.(?:jpe?g|png|webp)$/i;
const EXTENSION_RE = /\.(?:jpe?g|png|webp)$/i;

/** A imagem é um flyer de evento elegível a variantes responsivas? */
export function isResponsiveImage(src?: string | null): src is string {
  return typeof src === 'string' && INSTAGRAM_IMAGE_RE.test(src);
}

/** `srcset` WebP com as quatro larguras publicadas para o flyer. */
export function responsiveSrcSet(src?: string | null): string | null {
  if (!isResponsiveImage(src)) return null;

  return RESPONSIVE_IMAGE_WIDTHS.map(
    (width) => `${src.replace(EXTENSION_RE, '')}-${width}.webp ${width}w`,
  ).join(', ');
}

/** Caminho da variante WebP de uma largura (mesma regra de `scripts/lib/images.mjs`). */
export function responsiveVariantPath(src: string | null | undefined, width: number): string | null {
  if (!isResponsiveImage(src)) return null;
  return `${src.replace(EXTENSION_RE, '')}-${width}.webp`;
}
