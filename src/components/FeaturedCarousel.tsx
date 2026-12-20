import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Event } from '../types/event';
import { CategoryBadge } from './CategoryBadge';
import { SponsoredBadge } from './SponsoredBadge';
import { EventImage } from './EventImage';
import { saveLastVisited } from '../utils/lastVisited';
import { usePromotionView } from '../hooks/usePromotionView';
import { trackPromotionSelect } from '../lib/analytics';
import {
  formatShortDate,
  formatEventTime,
  generateEventSlug,
} from '../utils/date';

const AUTOPLAY_MS = 5000;
const TALL_HEIGHT = 330;
const WIDE_HEIGHT = 480;
/** Slides vizinhos que já carregam a imagem antes de virarem ativos. */
const LOAD_RADIUS = 1;
/** Largura ocupada pelo slide ativo (mesma referência do layout). */
const SLIDE_SIZES = '(min-width: 1024px) 480px, (min-width: 640px) 360px, 248px';

interface FeaturedCarouselProps {
  events: Event[];
}

/**
 * Carrossel de destaques no formato da Sympla: o slide ativo fica centralizado
 * e maior, os vizinhos aparecem em "peek" nas laterais, com setas, dots e
 * autoplay. A altura do carrossel é fixa para a navegação não se deslocar e
 * cada flyer mantém a proporção original (sem corte nem distorção).
 *
 * Para o efeito circular, os eventos são renderizados em três cópias e o
 * carrossel começa na cópia do meio. Ao alcançar uma ponta, o componente salta
 * de forma instantânea para o equivalente da cópia do meio.
 */
export function FeaturedCarousel({ events }: FeaturedCarouselProps) {
  const total = events.length;
  const shouldLoop = total > 1;
  const copies = shouldLoop ? 3 : 1;

  // Query da lista atual: o Link navega antes do clique borbulhar, então
  // `window.location` já aponta para o detalhe quando `saveLastVisited` roda.
  const { search: listSearch } = useLocation();

  const slides = useMemo(() => {
    if (total === 0) return [];
    return Array.from({ length: copies }, (_, copy) =>
      events.map((event, logicalIndex) => ({ event, logicalIndex, copy })),
    ).flat();
  }, [copies, events, total]);

  const initialPosition = shouldLoop ? total : 0;

  const railRef = useRef<HTMLDivElement>(null);
  const dotsRef = useRef<HTMLDivElement>(null);
  const scrollTimer = useRef<number | null>(null);
  const pauseReasons = useRef(new Set<string>());
  const positionRef = useRef(initialPosition);

  const [position, setPosition] = useState(initialPosition);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const [railWidth, setRailWidth] = useState(0);
  const [isWide, setIsWide] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 640px)').matches,
  );

  const active = total > 0 ? ((position % total) + total) % total : 0;
  const activeEvent = events[active] ?? events[0];

  // Impressão do patrocinado conta para o slide ativo com o carrossel visível.
  const sectionRef = useRef<HTMLElement>(null);
  usePromotionView(sectionRef, activeEvent, 'home_carousel');

  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  // A fileira de dots pode rolar no mobile: oito alvos de 44px não cabem em
  // 320px. Mantém o dot ativo visível sem mexer no rail principal.
  useEffect(() => {
    const row = dotsRef.current;
    const dot = row?.children[active] as HTMLElement | undefined;
    if (!row || !dot || row.scrollWidth <= row.clientWidth) return;

    const target = dot.offsetLeft - (row.clientWidth - dot.offsetWidth) / 2;
    row.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }, [active]);

  // Largura disponível para dimensionar os slides (o rail tem padding 50%).
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;

    const update = () => setRailWidth(rail.clientWidth);
    update();

    const observer = new ResizeObserver(update);
    observer.observe(rail);
    return () => observer.disconnect();
  }, []);

  // O breakpoint define a altura máxima do slide ativo.
  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 640px)');
    const handleChange = () => setIsWide(mediaQuery.matches);

    handleChange();
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const center = useCallback((index: number, behavior: ScrollBehavior = 'smooth') => {
    const rail = railRef.current;
    const slide = rail?.children[index] as HTMLElement | undefined;
    if (!rail || !slide) return;

    const target = slide.offsetLeft + slide.offsetWidth / 2 - rail.clientWidth / 2;
    if (behavior === 'auto') {
      // O CSS global usa scroll-behavior:smooth; o override garante o salto.
      const previous = rail.style.scrollBehavior;
      rail.style.scrollBehavior = 'auto';
      rail.scrollLeft = target;
      rail.style.scrollBehavior = previous;
      return;
    }

    rail.scrollTo({ left: target, behavior });
  }, []);

  // Volta para a cópia do meio sem mudança visual (as três cópias são iguais).
  const normalizePosition = useCallback(
    (index: number) => {
      if (!shouldLoop || total === 0) return index;
      if (index >= total && index < total * 2) return index;

      const logical = ((index % total) + total) % total;
      const next = total + logical;
      positionRef.current = next;
      setPosition(next);
      center(next, 'auto');
      return next;
    },
    [center, shouldLoop, total],
  );

  const goToPosition = useCallback(
    (index: number, behavior: ScrollBehavior = 'smooth') => {
      if (slides.length === 0) return;

      let target = index;
      if (target < 0 || target >= slides.length) {
        const logical = ((index % total) + total) % total;
        target = total + logical;
      }

      positionRef.current = target;
      setPosition(target);
      center(target, behavior);
    },
    [center, slides.length, total],
  );

  // Dots: escolhe a cópia mais próxima para o menor deslocamento.
  const goToLogical = useCallback(
    (logical: number, behavior: ScrollBehavior = 'smooth') => {
      if (total === 0) return;

      const candidates = shouldLoop
        ? [logical, total + logical, total * 2 + logical]
        : [logical];
      const target = candidates.reduce((best, candidate) =>
        Math.abs(candidate - positionRef.current) < Math.abs(best - positionRef.current)
          ? candidate
          : best,
      );

      goToPosition(target, behavior);
    },
    [goToPosition, shouldLoop, total],
  );

  const nearestIndex = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return 0;

    const railCenter = rail.scrollLeft + rail.clientWidth / 2;
    let best = 0;
    let min = Number.POSITIVE_INFINITY;

    Array.from(rail.children).forEach((child, index) => {
      const slide = child as HTMLElement;
      const slideCenter = slide.offsetLeft + slide.offsetWidth / 2;
      const distance = Math.abs(slideCenter - railCenter);
      if (distance < min) {
        min = distance;
        best = index;
      }
    });

    return best;
  }, []);

  // Arraste/swipe: o snap centraliza e o slide ativo acompanha a rolagem.
  const handleScroll = useCallback(() => {
    if (scrollTimer.current !== null) window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => {
      const nearest = nearestIndex();
      const inMiddle =
        !shouldLoop || (nearest >= total && nearest < total * 2);

      if (!inMiddle) {
        normalizePosition(nearest);
        return;
      }

      if (nearest !== positionRef.current) {
        positionRef.current = nearest;
        setPosition(nearest);
      }
    }, 140);
  }, [nearestIndex, normalizePosition, shouldLoop, total]);

  const resizeTimer = useRef<number | null>(null);
  const handleResize = useCallback(() => {
    if (resizeTimer.current !== null) window.clearTimeout(resizeTimer.current);
    resizeTimer.current = window.setTimeout(() => {
      center(positionRef.current, 'auto');
    }, 120);
  }, [center]);

  useEffect(() => {
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [handleResize]);

  // Autoplay de 5s; pausa no hover, no foco, na aba oculta e com reduced motion.
  useEffect(() => {
    if (total < 2) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motionQuery.matches) pauseReasons.current.add('reduced');

    const handleMotion = (event: MediaQueryListEvent) => {
      if (event.matches) pauseReasons.current.add('reduced');
      else pauseReasons.current.delete('reduced');
    };

    const handleVisibility = () => {
      if (document.hidden) pauseReasons.current.add('hidden');
      else pauseReasons.current.delete('hidden');
    };

    motionQuery.addEventListener('change', handleMotion);
    document.addEventListener('visibilitychange', handleVisibility);

    let elapsed = 0;
    let lastTick = performance.now();
    const interval = window.setInterval(() => {
      const now = performance.now();
      const delta = now - lastTick;
      lastTick = now;

      if (pauseReasons.current.size > 0) return;

      elapsed += delta;
      if (elapsed >= AUTOPLAY_MS) {
        elapsed = 0;
        goToPosition(positionRef.current + 1);
      }
    }, 250);

    return () => {
      window.clearInterval(interval);
      motionQuery.removeEventListener('change', handleMotion);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [goToPosition, total]);

  // Centraliza a cópia do meio (ou o único card) depois que o rail é medido.
  useEffect(() => {
    const next = shouldLoop ? total : 0;

    const frame = requestAnimationFrame(() => {
      positionRef.current = next;
      setPosition(next);
      center(next, 'auto');
    });
    return () => cancelAnimationFrame(frame);
  }, [center, shouldLoop, total]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToPosition(positionRef.current + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToPosition(positionRef.current - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      goToLogical(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      goToLogical(total - 1);
    }
  };

  const pause = (reason: string) => pauseReasons.current.add(reason);
  const resume = (reason: string) => pauseReasons.current.delete(reason);

  const maxHeight = isWide ? WIDE_HEIGHT : TALL_HEIGHT;
  const availableWidth = Math.max(200, (railWidth || (isWide ? 900 : 360)) - (isWide ? 88 : 36));

  if (total === 0) return null;

  const eventSlug = generateEventSlug(activeEvent.date, activeEvent.title);

  return (
    <section ref={sectionRef} className="mb-6">
      {/* Dá hierarquia ao h3 de cada slide (h1 > h2 > h3) sem mudar o visual. */}
      <h2 className="sr-only">Eventos em destaque</h2>
      <div
        role="region"
        aria-roledescription="carrossel"
        aria-label="Eventos em destaque"
        onPointerEnter={() => pause('hover')}
        onPointerLeave={() => resume('hover')}
        onFocus={() => pause('focus')}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) resume('focus');
        }}
      >
        <div className="relative">
          <div
            ref={railRef}
            className="scrollbar-hide flex h-[370px] snap-x snap-mandatory items-center gap-[18px] overflow-x-auto overflow-y-hidden overscroll-x-contain px-[50%] scroll-smooth focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 sm:h-[520px] sm:gap-[26px]"
            tabIndex={0}
            onKeyDown={handleKeyDown}
            onScroll={handleScroll}
          >
            {slides.map(({ event, logicalIndex, copy }, index) => {
              const ratio = ratios[event.id] ?? 0.75;
              // Mantém a proporção do flyer: reduz a altura quando a largura
              // máxima é atingida (ex.: flyers 16:9 em telas estreitas).
              const height = Math.min(maxHeight, availableWidth / ratio);
              const width = height * ratio;
              const slug = generateEventSlug(event.date, event.title);
              const isActive = index === position;
              const isClone = copies > 1 && copy !== 1;
              // Só o slide ativo e os vizinhos baixam o flyer. As cópias
              // distantes e os slides fora da janela ficam no placeholder até
              // a navegação chegar perto — evita 8 imagens na primeira carga.
              const shouldLoad = Math.abs(index - position) <= LOAD_RADIUS;

              return (
                <div
                  key={`${event.id}-${copy}`}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${logicalIndex + 1} de ${total}`}
                  aria-hidden={isClone || undefined}
                  data-active={isActive}
                  data-copy={copy}
                  className={[
                    'relative shrink-0 snap-center snap-always transition-[transform,opacity] duration-300 ease-out',
                    isActive ? 'z-10 scale-100 opacity-100' : 'scale-[0.82] opacity-45',
                  ].join(' ')}
                  style={{ width: `${Math.round(width)}px`, height: `${Math.round(height)}px` }}
                >
                  <Link
                    to={`/evento/${slug}/`}
                    aria-label={`Ver detalhes de ${event.title}`}
                    tabIndex={isClone ? -1 : undefined}
                    onClick={(click: MouseEvent<HTMLAnchorElement>) => {
                      // Vizinho: centraliza primeiro, evitando navegação acidental.
                      if (!isActive) {
                        click.preventDefault();
                        goToPosition(index);
                        return;
                      }
                      trackPromotionSelect(
                        { slug, sponsorship: event.sponsorship },
                        'home_carousel',
                      );
                      if (
                        click.button !== 0 ||
                        click.metaKey ||
                        click.ctrlKey ||
                        click.shiftKey ||
                        click.altKey
                      ) {
                        return;
                      }
                      saveLastVisited(slug, listSearch);
                    }}
                    className="block h-full w-full rounded-2xl bg-gradient-to-br from-sky-50 to-sky-100 shadow-[0_22px_45px_-28px_rgba(15,23,42,0.55)] focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:from-slate-900 dark:to-sky-900/30 dark:shadow-[0_22px_45px_-28px_rgba(0,0,0,0.85)] dark:focus-visible:ring-offset-slate-950"
                  >
                    <EventImage
                      src={shouldLoad ? event.thumbnail : null}
                      alt={`Flyer — ${event.title}`}
                      priority={isActive}
                      sizes={SLIDE_SIZES}
                      className="h-full w-full rounded-2xl object-contain"
                      aspectRatio={`${width} / ${height}`}
                      onLoad={(loadEvent) => {
                        const image = loadEvent.currentTarget;
                        if (!image.naturalWidth || !image.naturalHeight) return;
                        // Cópias fora da janela carregam o placeholder; ele não
                        // pode sobrescrever a proporção real do flyer.
                        if (image.currentSrc.endsWith('/images/placeholder.svg')) return;

                        const nextRatio = image.naturalWidth / image.naturalHeight;
                        setRatios((previous) =>
                          Math.abs((previous[event.id] ?? 0) - nextRatio) < 0.001
                            ? previous
                            : { ...previous, [event.id]: nextRatio },
                        );

                        if (index === positionRef.current) {
                          requestAnimationFrame(() => center(index, 'auto'));
                        }
                      }}
                    />
                  </Link>
                </div>
              );
            })}
          </div>

          {total > 1 && (
            <>
              <button
                type="button"
                onClick={() => goToPosition(positionRef.current - 1)}
                aria-label="Destaque anterior"
                className="absolute left-0 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white text-sky-600 shadow-[0_8px_20px_-12px_rgba(15,23,42,0.45)] transition-colors hover:border-sky-300 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400 dark:hover:border-sky-600 dark:hover:bg-sky-900/20 dark:focus-visible:ring-offset-slate-950"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => goToPosition(positionRef.current + 1)}
                aria-label="Próximo destaque"
                className="absolute right-0 top-1/2 z-20 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white text-sky-600 shadow-[0_8px_20px_-12px_rgba(15,23,42,0.45)] transition-colors hover:border-sky-300 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400 dark:hover:border-sky-600 dark:hover:bg-sky-900/20 dark:focus-visible:ring-offset-slate-950"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        {total > 1 && (
          <div
            ref={dotsRef}
            role="group"
            className="mt-1 flex w-full max-w-full gap-1 overflow-x-auto scrollbar-hide px-1 sm:justify-center sm:overflow-visible"
            aria-label="Selecionar destaque"
          >
            {events.map((event, index) => (
              <button
                key={event.id}
                type="button"
                onClick={() => goToLogical(index)}
                aria-label={`Ir para ${event.title}`}
                aria-current={index === active ? 'true' : 'false'}
                className="flex h-11 w-11 shrink-0 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2"
              >
                <span
                  className={[
                    'block h-2 rounded-full transition-all duration-200',
                    index === active ? 'w-5 bg-sky-500' : 'w-2 bg-gray-300 dark:bg-slate-600',
                  ].join(' ')}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        )}

        <div className="flex min-h-[132px] flex-col items-center pt-1 text-center">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <CategoryBadge category={activeEvent.category} />
            <SponsoredBadge event={activeEvent} />
          </div>
          <h3 className="mb-1 mt-2 line-clamp-2 min-h-[2.3em] max-w-xl text-lg font-bold leading-tight tracking-tight text-gray-900 sm:text-2xl dark:text-slate-100">
            {activeEvent.title}
          </h3>
          <p className="mb-3 max-w-xl truncate text-xs text-gray-500 dark:text-slate-400">
            <time dateTime={activeEvent.date}>{formatShortDate(activeEvent.date)}</time>
            {' · '}
            {formatEventTime(activeEvent)}
            {' · '}
            <span className="not-italic">{activeEvent.location}</span>
          </p>
          <Link
            to={`/evento/${eventSlug}/`}
            onClick={(click) => {
              trackPromotionSelect(
                { slug: eventSlug, sponsorship: activeEvent.sponsorship },
                'home_carousel',
              );
              if (
                click.button !== 0 ||
                click.metaKey ||
                click.ctrlKey ||
                click.shiftKey ||
                click.altKey
              ) {
                return;
              }
              saveLastVisited(eventSlug, listSearch);
            }}
            className="flex min-h-11 items-center rounded-full bg-sky-500 px-5 text-sm font-semibold text-white shadow-md transition-colors hover:bg-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
          >
            Ver detalhes do evento
          </Link>
        </div>
      </div>
    </section>
  );
}
