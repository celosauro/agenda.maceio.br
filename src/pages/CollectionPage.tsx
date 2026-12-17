import { useMemo } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { EventCard, Footer, PresenterCredit, ThemeToggle, Wordmark, ChipRail } from '../components';
import { activePresenter, allEvents } from '../data/allEvents';
import { getVenueBySlug } from '../data/venues';
import { usePageMeta } from '../hooks/usePageMeta';
import type { Event, EventCategory } from '../types/event';
import { isPastEvent, isThisWeekend, isToday, isWithinNextDays } from '../utils/date';
import { orderEventsForDisplay } from '../utils/sponsors';
import {
  LANDING_PAGES,
  getDatePage,
  type LandingPageCopy,
} from '../utils/landingPages';
import {
  DANCE_FAMILIES,
  DANCE_STYLES,
  danceFamilyPath,
  danceStylePath,
} from '../utils/danceStyles';
import { getPublishedDancePages } from '../utils/dancePages';
import { formatMetaDate } from '../utils/eventMeta';
import {
  danceHubLinks,
  danceLinkForCategory,
  musicLinkForDanceStyle,
  type RelatedLinksBlock,
} from '../utils/genreLinks';
import { NotFoundPage } from './NotFoundPage';

function upcomingEvents(): Event[] {
  return allEvents.filter((event) => !isPastEvent(event));
}

function eventsForDate(pageKey: string): Event[] {
  const upcoming = upcomingEvents();

  switch (pageKey) {
    case 'today':
      return upcoming.filter((event) => isToday(event.date));
    case 'weekend':
      return upcoming.filter((event) => isThisWeekend(event.date));
    case 'next-days':
      return upcoming.filter((event) => isWithinNextDays(event.date));
    default:
      return upcoming;
  }
}

/**
 * Atalhos de estilo e família exibidos dentro da categoria Dança. Só lista o
 * que tem evento futuro: nada de páginas vazias a partir daqui.
 */
function DanceStyleLinks() {
  const { families, styles } = useMemo(() => {
    const published = getPublishedDancePages(
      upcomingEvents().filter((event) => event.category === 'DANCA'),
    );

    return {
      families: DANCE_FAMILIES.filter((family) =>
        published.familyKeys.has(family.key),
      ).map((family) => ({
        family,
        count: published.familyCounts.get(family.key) ?? 0,
      })),
      styles: DANCE_STYLES.filter((style) => published.styleKeys.has(style.key)).map(
        (style) => ({
          style,
          count: published.styleCounts.get(style.key) ?? 0,
        }),
      ),
    };
  }, []);

  if (families.length === 0 && styles.length === 0) return null;

  return (
    <section className="mt-8 border-t border-gray-200 pt-6 dark:border-slate-800">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
        Estilos de dança
      </h2>

      {families.length > 0 && (
        <nav aria-label="Famílias de dança" className="mt-3 flex flex-wrap gap-2">
          {families.map(({ family, count }) => (
            <Link
              key={family.key}
              to={danceFamilyPath(family.key)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-fuchsia-200 bg-fuchsia-50 px-4 text-sm font-medium text-fuchsia-900 hover:border-fuchsia-300 hover:bg-fuchsia-100 dark:border-fuchsia-900/60 dark:bg-fuchsia-950/40 dark:text-fuchsia-100"
            >
              {family.label}
              <span className="rounded-full bg-white/70 px-1.5 text-xs font-bold text-fuchsia-800 dark:bg-fuchsia-900/60 dark:text-fuchsia-100">
                {count}
              </span>
            </Link>
          ))}
        </nav>
      )}

      {styles.length > 0 && (
        <nav aria-label="Estilos de dança" className="mt-3 flex flex-wrap gap-2">
          {styles.map(({ style, count }) => (
            <Link
              key={style.key}
              to={danceStylePath(style.key)}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 hover:border-fuchsia-300 hover:text-fuchsia-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-fuchsia-600 dark:hover:text-fuchsia-200"
            >
              {style.label}
              <span className="text-xs text-gray-400 dark:text-slate-500">{count}</span>
            </Link>
          ))}
        </nav>
      )}
    </section>
  );
}

interface CollectionPageProps {
  page: LandingPageCopy;
  events: Event[];
  venueAddress?: string;
  venueInstagram?: string | null;
  relatedLinks?: RelatedLinksBlock | null;
}

function CollectionPage({ page, events, venueAddress, venueInstagram, relatedLinks }: CollectionPageProps) {
  usePageMeta({
    title: page.title,
    description: page.description,
    canonical: `${window.location.origin}${page.path}`,
    image: `${window.location.origin}/share/home.jpg`,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
  });

  const otherCategories = LANDING_PAGES.categories.filter(
    (item) => item.path !== page.path,
  );
  // Vitrine patrocinada fixa o primeiro card, como na home e no gerador estático.
  const orderedEvents = orderEventsForDisplay(events);

  return (
    <div className="min-h-[100dvh] bg-gray-50 flex flex-col dark:bg-slate-950">
      <header className="bg-white border-b border-gray-100 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:h-20 sm:px-6 lg:px-8">
          <Link
            to="/"
            aria-label="Agenda Maceió — página inicial"
            className="tap-zone rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-400 focus:ring-offset-2 dark:focus:ring-offset-slate-900"
          >
            <Wordmark className="text-lg" />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-gray-600 hover:text-sky-600 dark:text-slate-300 dark:hover:text-sky-400"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Agenda
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 focus:outline-none sm:px-6 sm:py-8 lg:px-8"
      >
        <nav aria-label="Breadcrumb" className="mb-4">
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-500 dark:text-slate-400">
            <li>
              <Link to="/" className="hover:text-sky-600 hover:underline dark:hover:text-sky-400">
                Eventos em Maceió
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li aria-current="page" className="text-gray-700 dark:text-slate-200">
              {page.h1}
            </li>
          </ol>
        </nav>

        <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl dark:text-slate-100">
          {page.h1}
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-gray-600 sm:text-base dark:text-slate-300">
          {page.intro}
        </p>
        {venueAddress && (
          <p className="mt-2 text-sm text-gray-500 dark:text-slate-400">
            Endereço: {venueAddress}
          </p>
        )}
        {venueInstagram && (
          <p className="mt-1 text-sm">
            <a
              href={`https://www.instagram.com/${venueInstagram}/`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              @{venueInstagram}
            </a>
          </p>
        )}

        {relatedLinks && relatedLinks.links.length > 0 && (
          <aside
            aria-label="Veja também"
            className="mt-4 rounded-xl border border-gray-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            <p className="text-gray-600 dark:text-slate-300">{relatedLinks.intro}</p>
            <nav aria-label="Links relacionados" className="mt-2 flex flex-wrap gap-2">
              {relatedLinks.links.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="inline-flex min-h-11 items-center rounded-full border border-sky-200 bg-sky-50 px-4 font-medium text-sky-800 transition-colors hover:border-sky-300 hover:bg-sky-100 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-100 dark:hover:bg-sky-900/60"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </aside>
        )}

        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          {LANDING_PAGES.dates.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 font-medium transition-colors ${
                item.path === page.path
                  ? 'border-sky-500 bg-sky-500 text-white'
                  : 'border-gray-200 bg-white text-sky-700 hover:border-sky-300 hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300'
              }`}
            >
              {item.shortLabel ?? item.h1}
            </Link>
          ))}
        </div>

        <section aria-labelledby="lista-eventos" className="mt-8">
          <h2
            id="lista-eventos"
            className="mb-2 flex items-center gap-2 text-lg font-bold text-gray-900 dark:text-slate-100"
          >
            <span className="h-6 w-1 rounded-full bg-gradient-to-b from-sky-400 to-sky-600" />
            {page.listHeading ??
              `${events.length} ${events.length === 1 ? 'evento encontrado' : 'eventos encontrados'}`}
          </h2>
          <p className="mb-4 text-sm text-gray-500 dark:text-slate-400">
            {events.length} {events.length === 1 ? 'evento encontrado' : 'eventos encontrados'} ·
            Agenda atualizada em{' '}
            <time dateTime={__BUILD_DATE__}>{formatMetaDate(__BUILD_DATE__)}</time>
          </p>

          {orderedEvents.length > 0 ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
                {orderedEvents.map((event, index) => (
                  <EventCard key={event.id} event={event} priority={index === 0} />
                ))}
              </div>
              {activePresenter && <PresenterCredit presenter={activePresenter} />}
            </>
          ) : (
            <div className="rounded-2xl border border-gray-100 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-gray-600 dark:text-slate-300">
                Nenhum evento encontrado para esta seleção no momento.
              </p>
              <Link
                to="/eventos/"
                className="mt-4 inline-flex min-h-11 items-center rounded-full bg-sky-500 px-5 font-semibold text-white hover:bg-sky-600"
              >
                Ver todos os eventos
              </Link>
            </div>
          )}
        </section>

        <section className="mt-10 border-t border-gray-200 pt-6 dark:border-slate-800">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
            Explore por categoria
          </h2>
          <nav aria-label="Categorias de eventos" className="mt-3">
            <ChipRail label="categorias">
              {otherCategories.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  className="inline-flex min-h-11 shrink-0 snap-start items-center whitespace-nowrap rounded-full border border-gray-200 bg-white px-4 text-sm text-gray-700 hover:border-sky-300 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-600 dark:hover:text-sky-300"
                >
                  {item.h1}
                </Link>
              ))}
            </ChipRail>
          </nav>
        </section>

        {page.key === 'DANCA' && <DanceStyleLinks />}
      </main>

      <Footer backLink mobileBar="none" />
    </div>
  );
}

export function DateCollectionPage({ pageKey }: { pageKey: string }) {
  const page = getDatePage(pageKey);
  if (!page) return <NotFoundPage />;

  return <CollectionPage page={page} events={eventsForDate(pageKey)} />;
}

export function CategoryCollectionPage() {
  const { slug } = useParams<{ slug: string }>();
  const page = LANDING_PAGES.categories.find((item) => item.slug === slug);
  const category = page?.key as EventCategory | undefined;

  const relatedLinks = useMemo(() => {
    if (!category) return null;
    if (category === 'DANCA') return danceHubLinks();
    if (category === 'SAMBA' || category === 'FORRO') {
      const published = getPublishedDancePages(
        upcomingEvents().filter((event) => event.category === 'DANCA'),
      );
      return danceLinkForCategory(category, published);
    }
    return null;
  }, [category]);

  if (!page || !category) return <NotFoundPage />;

  const events = upcomingEvents().filter((event) => event.category === category);

  return (
    <CollectionPage page={page} events={events} relatedLinks={relatedLinks} />
  );
}

/**
 * Página de um estilo de dança (ex.: `/categorias/danca/forro/`).
 *
 * A categoria continua sendo `DANCA`; o estilo é um recorte secundário. A
 * página só existe quando o registro conhece o estilo.
 */
export function DanceStyleCollectionPage() {
  const { slug } = useParams<{ slug: string }>();
  const style = DANCE_STYLES.find((item) => item.slug === slug);
  const relatedLinks = useMemo(
    () => (style ? musicLinkForDanceStyle(style.key) : null),
    [style],
  );

  if (!style) return <NotFoundPage />;

  const events = upcomingEvents().filter(
    (event) => event.category === 'DANCA' && (event.danceStyles ?? []).includes(style.key),
  );

  const page: LandingPageCopy = {
    key: `dance-style:${style.key}`,
    slug: style.slug,
    path: `/categorias/danca/${style.slug}/`,
    shortLabel: style.label,
    h1: `${style.label} em Maceió`,
    title: style.title,
    description: style.description,
    intro: style.intro,
  };

  return (
    <CollectionPage page={page} events={events} relatedLinks={relatedLinks} />
  );
}

/**
 * Página de uma família de dança (ex.: `/categorias/danca/salao/`). Agrupa os
 * estilos da família; "Dança de salão" é um recorte, não uma categoria.
 */
export function DanceFamilyCollectionPage() {
  const { slug } = useParams<{ slug: string }>();
  const family = DANCE_FAMILIES.find((item) => item.slug === slug);
  if (!family) return <NotFoundPage />;

  const familyStyles = new Set(
    DANCE_STYLES.filter((style) => style.family === family.key).map((style) => style.key),
  );
  const events = upcomingEvents().filter(
    (event) =>
      event.category === 'DANCA' &&
      (event.danceStyles ?? []).some((key) => familyStyles.has(key)),
  );

  const page: LandingPageCopy = {
    key: `dance-family:${family.key}`,
    slug: family.slug,
    path: `/categorias/danca/${family.slug}/`,
    shortLabel: family.label,
    h1: `${family.label} em Maceió`,
    title: family.title,
    description: family.description,
    intro: family.intro,
  };

  return <CollectionPage page={page} events={events} />;
}

/**
 * Resolve o slug de dança: primeiro estilo, depois família. Assim uma única
 * rota atende `/categorias/danca/forro/` e `/categorias/danca/salao/`.
 */
export function DanceCollectionPage() {
  const { slug } = useParams<{ slug: string }>();
  if (DANCE_STYLES.some((style) => style.slug === slug)) {
    return <DanceStyleCollectionPage />;
  }
  return <DanceFamilyCollectionPage />;
}

export function VenueCollectionPage() {
  const { slug } = useParams<{ slug: string }>();
  const venue = getVenueBySlug(slug);

  if (!venue) return <NotFoundPage />;

  // Slugs alternativos (`/locais/rex-jazz-bar/`) levam à URL canônica.
  if (venue.slug !== slug) {
    return <Navigate to={venue.path ?? `/?local=${venue.slug}`} replace />;
  }

  // A página estática só existe com 2+ eventos futuros. Abaixo disso, o
  // fallback é a home com o filtro de local.
  if (!venue.hasPage || !venue.path) {
    return <Navigate to={`/?local=${venue.slug}`} replace />;
  }

  const page: LandingPageCopy = {
    key: `venue:${venue.slug}`,
    slug: venue.slug,
    path: venue.path,
    h1: `${venue.name} em Maceió`,
    title: `${venue.name} em Maceió: programação — Agenda Maceió`,
    description: `Programação do ${venue.name} em Maceió: veja os próximos eventos, datas, horários e como chegar.`,
    intro: `Confira o que acontece no ${venue.name}, em Maceió. A agenda reúne os próximos eventos do local com data, horário e informações de acesso.`,
  };

  return (
    <CollectionPage
      page={page}
      events={venue.events}
      venueAddress={venue.address}
      venueInstagram={venue.instagram}
    />
  );
}


