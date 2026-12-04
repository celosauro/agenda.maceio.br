import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { EventCard, Footer, ThemeToggle, Wordmark } from '../components';
import { allEvents } from '../data/allEvents';
import { usePageMeta } from '../hooks/usePageMeta';
import type { Event, EventCategory } from '../types/event';
import { isPastEvent, isThisWeekend, isToday, isWithinNextDays } from '../utils/date';
import {
  LANDING_PAGES,
  getDatePage,
  type LandingPageCopy,
} from '../utils/landingPages';
import { slugify } from '../utils/slug';
import { NotFoundPage } from './NotFoundPage';

function upcomingEvents(): Event[] {
  return allEvents.filter((event) => !isPastEvent(event.date));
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

interface CollectionPageProps {
  page: LandingPageCopy;
  events: Event[];
  venueAddress?: string;
}

function CollectionPage({ page, events, venueAddress }: CollectionPageProps) {
  usePageMeta({
    title: page.title,
    description: page.description,
    canonical: `${window.location.origin}${page.path}`,
    image: `${window.location.origin}/share/home.jpg`,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
  });

  const otherDates = LANDING_PAGES.dates.filter((item) => item.path !== page.path);
  const otherCategories = LANDING_PAGES.categories.filter(
    (item) => item.path !== page.path,
  );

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
                Agenda Maceió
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
            className="mb-4 flex items-center gap-2 text-lg font-bold text-gray-900 dark:text-slate-100"
          >
            <span className="h-6 w-1 rounded-full bg-gradient-to-b from-sky-400 to-sky-600" />
            {events.length} {events.length === 1 ? 'evento encontrado' : 'eventos encontrados'}
          </h2>

          {events.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
              {events.map((event, index) => (
                <EventCard key={event.id} event={event} priority={index === 0} />
              ))}
            </div>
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
          <nav aria-label="Categorias de eventos" className="mt-3 flex flex-wrap gap-2">
            {otherCategories.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className="inline-flex min-h-11 items-center rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 hover:border-sky-300 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-600 dark:hover:text-sky-300"
              >
                {item.h1}
              </Link>
            ))}
          </nav>

          <h2 className="mt-6 text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400">
            Outras datas
          </h2>
          <nav aria-label="Outras datas" className="mt-3 flex flex-wrap gap-2">
            {otherDates.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className="inline-flex min-h-11 items-center rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-700 hover:border-sky-300 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-600 dark:hover:text-sky-300"
              >
                {item.h1}
              </Link>
            ))}
          </nav>
        </section>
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
  if (!page) return <NotFoundPage />;

  const category = page.key as EventCategory;
  const events = upcomingEvents().filter((event) => event.category === category);

  return <CollectionPage page={page} events={events} />;
}

export function VenueCollectionPage() {
  const { slug } = useParams<{ slug: string }>();
  const venues = useMemo(() => {
    const map = new Map<string, { name: string; address: string; events: Event[] }>();
    const cityOnly = new Set([
      'maceio',
      'maceio al',
      'maceio alagoas',
      'maceio alagoas brasil',
      'maceio brasil',
      'maceio brazil',
      'alagoas',
      'brasil',
    ]);

    for (const event of upcomingEvents()) {
      const name = event.location?.trim();
      if (!name) continue;

      const key = slugify(name);
      if (!key || cityOnly.has(key.replace(/-/g, ' '))) continue;

      const current = map.get(key) ?? { name, address: event.address || '', events: [] };
      if (!current.address && event.address) current.address = event.address;
      current.events.push(event);
      map.set(key, current);
    }

    return [...map.entries()]
      .filter(([, venue]) => venue.events.length >= 2)
      .map(([venueSlug, venue]) => ({ slug: venueSlug, ...venue }))
      .sort((a, b) => b.events.length - a.events.length || a.name.localeCompare(b.name));
  }, []);

  const venue = venues.find((item) => item.slug === slug);
  if (!venue) return <NotFoundPage />;

  const page: LandingPageCopy = {
    key: `venue:${venue.slug}`,
    slug: venue.slug,
    path: `/locais/${venue.slug}/`,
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
    />
  );
}


