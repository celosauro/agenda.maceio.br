import { useState } from 'react';
import type { ReactNode } from 'react';
import { EventImage } from './EventImage';
import { responsiveVariantPath } from '../utils/responsiveImage';

/**
 * Proporção fixa da moldura do flyer (4:5, o formato de post do Instagram).
 * Todos os cards e a página do evento usam a mesma altura, qualquer que seja o
 * formato do flyer; o espelho no HTML estático fica em
 * `scripts/build/generate-static-pages.mjs` (`FLYER_FRAME_RATIO`).
 */
const FLYER_FRAME_RATIO = '4 / 5';

interface FlyerFrameProps {
  src?: string | null;
  alt?: string;
  priority?: boolean;
  sizes?: string;
  /** Classes da moldura (largura, cantos, hover do grupo etc.). */
  className?: string;
  /** Classes extras do `<img>` (ex.: zoom no hover do card). */
  imageClassName?: string;
  /** Sobreposições (categoria, preço) desenhadas por cima do flyer. */
  children?: ReactNode;
}

function backdropUrl(src: string): string {
  // Em produção, a variante de 320 px basta para um fundo desfocado; em dev
  // (sem variantes) usa a própria base, que já está no cache do navegador.
  const path = (import.meta.env.PROD && responsiveVariantPath(src, 320)) || src;
  return `url("${path.replace(/["\\\n]/g, encodeURIComponent)}")`;
}

/**
 * Moldura 4:5 do flyer: a imagem aparece inteira (`object-contain`) e as sobras
 * (quadrado, 3:4, 9:16…) são preenchidas pela própria imagem ampliada e
 * desfocada. O fundo é decorativo (`aria-hidden`, via CSS) e só entra depois
 * que o flyer carrega, para não disputar banda com ele nem furar o lazy load.
 */
export function FlyerFrame({
  src,
  alt = '',
  priority = false,
  sizes,
  className = '',
  imageClassName = '',
  children,
}: FlyerFrameProps) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const showBackdrop = Boolean(src) && loadedSrc === src;

  return (
    <div
      data-event-image-frame
      className={`relative overflow-hidden bg-gradient-to-br from-sky-100 to-sky-50 dark:from-sky-900/40 dark:to-slate-900 ${className}`}
      style={{ aspectRatio: FLYER_FRAME_RATIO }}
    >
      {showBackdrop && src && (
        <div
          aria-hidden="true"
          data-flyer-backdrop
          className="absolute -inset-[10%] bg-cover bg-center blur-2xl brightness-90 saturate-125"
          style={{ backgroundImage: backdropUrl(src) }}
        />
      )}
      <EventImage
        src={src}
        alt={alt}
        priority={priority}
        sizes={sizes}
        aspectRatio={FLYER_FRAME_RATIO}
        className={`relative w-full h-full object-contain ${imageClassName}`}
        onLoad={(e) => {
          if (src && !e.currentTarget.src.endsWith('/placeholder.svg')) {
            setLoadedSrc(src);
          }
        }}
      />
      {children}
    </div>
  );
}
