import { useState } from 'react';
import type { ReactEventHandler } from 'react';
import { responsiveSrcSet } from '../utils/responsiveImage';

const PLACEHOLDER = '/images/placeholder.svg';

interface EventImageProps {
  src?: string | null;
  alt?: string;
  /** Marca como candidato a LCP: carrega sem lazy e com prioridade alta. */
  priority?: boolean;
  className?: string;
  /** Proporção padrão (CSS aspect-ratio) antes da imagem carregar. */
  aspectRatio?: string;
  /**
   * Largura que a imagem ocupa no layout, para o navegador escolher a variante
   * certa do `srcset`. Ex.: `(min-width: 1024px) 380px, 92vw`.
   */
  sizes?: string;
  /** Callback com o evento de load (usado para ler a proporção real). */
  onLoad?: ReactEventHandler<HTMLImageElement>;
}

/**
 * <img> responsivo de eventos: placeholder local (sem dependência externa),
 * lazy/eager conforme prioridade, dimensões explícitas (CLS 0) e variantes WebP
 * geradas no build. Em desenvolvimento não há variantes, então o navegador usa
 * a base JPEG normalmente.
 */
export function EventImage({
  src,
  alt = '',
  priority = false,
  className = '',
  aspectRatio = '3 / 4',
  sizes = '100vw',
  onLoad,
}: EventImageProps) {
  const [currentSrc, setCurrentSrc] = useState(src || PLACEHOLDER);

  // Se o prop mudar (navegação entre eventos), volta ao src real.
  const [lastProp, setLastProp] = useState(src);
  if (src !== lastProp) {
    setLastProp(src);
    setCurrentSrc(src || PLACEHOLDER);
  }

  const srcSet = import.meta.env.PROD ? responsiveSrcSet(currentSrc) : null;

  return (
    <picture className="contents">
      {srcSet && (
        <source type="image/webp" srcSet={srcSet} sizes={sizes} />
      )}
      <img
        src={currentSrc}
        alt={alt}
        width={800}
        height={1067}
        style={{ aspectRatio }}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        decoding="async"
        onLoad={onLoad}
        className={className}
        onError={() => {
          if (currentSrc !== PLACEHOLDER) setCurrentSrc(PLACEHOLDER);
        }}
      />
    </picture>
  );
}
