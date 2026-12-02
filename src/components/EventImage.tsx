import { useState } from 'react';
import type { ReactEventHandler } from 'react';

const PLACEHOLDER = '/images/placeholder.svg';

interface EventImageProps {
  src?: string | null;
  alt?: string;
  /** Marca como candidato a LCP: carrega sem lazy e com prioridade alta. */
  priority?: boolean;
  className?: string;
  /** Proporção padrão (CSS aspect-ratio) antes da imagem carregar. */
  aspectRatio?: string;
  /** Callback com o evento de load (usado para ler a proporção real). */
  onLoad?: ReactEventHandler<HTMLImageElement>;
}

/**
 * <img> único de eventos: placeholder local (sem dependência externa),
 * lazy/eager conforme prioridade, dimensões explícitas (CLS 0).
 */
export function EventImage({
  src,
  alt = '',
  priority = false,
  className = '',
  aspectRatio = '3 / 4',
  onLoad,
}: EventImageProps) {
  const [currentSrc, setCurrentSrc] = useState(src || PLACEHOLDER);

  // Se o prop mudar (navegação entre eventos), volta ao src real.
  const [lastProp, setLastProp] = useState(src);
  if (src !== lastProp) {
    setLastProp(src);
    setCurrentSrc(src || PLACEHOLDER);
  }

  return (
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
  );
}
