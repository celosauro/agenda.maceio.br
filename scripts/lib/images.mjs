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

/**
 * Dimensões intrínsecas lidas do cabeçalho de um JPEG, PNG ou WebP, sem
 * decodificar a imagem. Devolve `null` quando o formato não é reconhecido.
 *
 * O HTML estático usa esses valores no `width`/`height` do `<img>`: o navegador
 * reserva o espaço na proporção real do flyer (quadrado, 4:5, 9:16…) e a página
 * não salta quando a imagem chega.
 */
export function readImageSize(buffer) {
  if (!buffer || buffer.length < 24) return null;

  // PNG: assinatura + chunk IHDR (largura e altura big-endian).
  if (buffer.readUInt32BE(0) === 0x89504e47 && buffer.toString('ascii', 12, 16) === 'IHDR') {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }

  // WebP: RIFF....WEBP seguido de VP8 / VP8L / VP8X.
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buffer.toString('ascii', 12, 16);
    if (chunk === 'VP8 ' && buffer.length >= 30) {
      return {
        width: buffer.readUInt16LE(26) & 0x3fff,
        height: buffer.readUInt16LE(28) & 0x3fff,
      };
    }
    if (chunk === 'VP8L' && buffer.length >= 25) {
      const bits = buffer.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X' && buffer.length >= 30) {
      return { width: buffer.readUIntLE(24, 3) + 1, height: buffer.readUIntLE(27, 3) + 1 };
    }
    return null;
  }

  // JPEG: percorre os segmentos até o primeiro SOFn (baseline ou progressivo).
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) return null;
      const marker = buffer[offset + 1];
      if (marker === 0xff) {
        offset += 1;
        continue;
      }
      const isSof =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) {
        return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
      }
      offset += 2 + buffer.readUInt16BE(offset + 2);
    }
  }

  return null;
}
