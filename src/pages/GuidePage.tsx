import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { AdSlot, EventCard, Footer, ThemeToggle, Wordmark } from '../components';
import { allEvents } from '../data/allEvents';
import { usePageMeta } from '../hooks/usePageMeta';
import { CATEGORY_CONFIG } from '../types/event';
import { isPastEvent, parseLocalDate } from '../utils/date';
import { categoryPath } from '../utils/landingPages';
import {
  GUIDES,
  GUIDES_HUB,
  GUIDES_HUB_PATH,
  getGuide,
  guidePath,
  type Guide,
} from '../utils/guides';
import { NotFoundPage } from './NotFoundPage';

const updatedFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function formatUpdated(dateISO: string): string {
  return updatedFormatter.format(parseLocalDate(dateISO));
}

function GuideHeader() {
  return (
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
  );
}

/**
 * Página de um guia editorial (`/guias/<slug>/`). Conteúdo original da
 * curadoria, com links contextuais para categorias e eventos futuros.
 */
export function GuidePage() {
  const { slug } = useParams<{ slug: string }>();
  const guide = slug ? getGuide(slug) : undefined;

  usePageMeta({
    title: guide ? `${guide.title} — Agenda Maceió` : 'Guia não encontrado — Agenda Maceió',
    description: guide?.description ?? 'O guia que você procura não existe ou foi removido.',
    canonical: guide ? `${window.location.origin}${guidePath(guide.slug)}` : undefined,
    image: `${window.location.origin}/share/home.jpg`,
    type: 'article',
    robots: guide
      ? 'index, follow, max-image-preview:large, max-snippet:-1'
      : 'noindex, follow',
  });

  // Eventos futuros das categorias do guia: a lista se mantém viva sozinha,
  // sem links quebrados para eventos que já passaram.
  const relatedEvents = useMemo(() => {
    if (!guide) return [];
    return allEvents
      .filter(
        (event) => !isPastEvent(event) && guide.categories.includes(event.category),
      )
      .slice(0, 6);
  }, [guide]);

  const relatedGuides = useMemo(() => {
    if (!guide) return [];
    return guide.relatedGuides
      .map((relatedSlug) => getGuide(relatedSlug))
      .filter((item): item is Guide => Boolean(item));
  }, [guide]);

  if (!guide) return <NotFoundPage />;

  return (
    <div className="min-h-[100dvh] bg-gray-50 flex flex-col dark:bg-slate-950">
      <GuideHeader />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 focus:outline-none sm:px-6 sm:py-8"
      >
        <nav aria-label="Breadcrumb" className="mb-4">
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-500 dark:text-slate-400">
            <li>
              <Link to="/" className="hover:text-sky-600 hover:underline dark:hover:text-sky-400">
                Agenda Maceió
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li>
              <Link
                to={GUIDES_HUB_PATH}
                className="hover:text-sky-600 hover:underline dark:hover:text-sky-400"
              >
                Guias
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li aria-current="page" className="min-w-0 truncate text-gray-700 dark:text-slate-200">
              {guide.title}
            </li>
          </ol>
        </nav>

        <article>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl dark:text-slate-100">
            {guide.title}
          </h1>
          <p className="mt-2 text-sm text-gray-500 dark:text-slate-400">
            Por <span className="font-medium text-gray-700 dark:text-slate-300">Curadoria Agenda Maceió</span>
            {' · '}
            <time dateTime={guide.updated}>Atualizado em {formatUpdated(guide.updated)}</time>
          </p>
          <p className="mt-4 text-base leading-relaxed text-gray-700 dark:text-slate-300">
            {guide.lead}
          </p>

          {guide.sections.map((section) => (
            <section key={section.heading} className="mt-8">
              <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100">
                {section.heading}
              </h2>
              {section.paragraphs.map((paragraph, index) => (
                <p
                  key={index}
                  className="mt-3 text-base leading-relaxed text-gray-600 dark:text-slate-300"
                >
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </article>

        {relatedEvents.length > 0 && (
          <section aria-labelledby="guia-eventos" className="mt-10">
            <h2
              id="guia-eventos"
              className="mb-4 text-lg font-bold text-gray-900 dark:text-slate-100"
            >
              Próximos eventos para programar
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {relatedEvents.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          </section>
        )}

        <section aria-labelledby="guia-explorar" className="mt-10 border-t border-gray-200 pt-6 dark:border-slate-800">
          <h2
            id="guia-explorar"
            className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-slate-400"
          >
            Continue explorando
          </h2>
          <nav aria-label="Categorias relacionadas" className="mt-3 flex flex-wrap gap-2">
            {guide.categories.map((category) => (
              <Link
                key={category}
                to={categoryPath(category)}
                className="inline-flex min-h-11 items-center rounded-full border border-gray-200 bg-white px-4 text-sm font-medium text-gray-700 hover:border-sky-300 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-600 dark:hover:text-sky-300"
              >
                {CATEGORY_CONFIG[category].label}
              </Link>
            ))}
          </nav>
          {relatedGuides.length > 0 && (
            <nav aria-label="Guias relacionados" className="mt-4 flex flex-col gap-2">
              {relatedGuides.map((related) => (
                <Link
                  key={related.slug}
                  to={guidePath(related.slug)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 -mx-2 text-sm font-semibold text-sky-700 hover:text-sky-600 hover:underline underline-offset-4 dark:text-sky-300 dark:hover:text-sky-200"
                >
                  <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {related.title}
                </Link>
              ))}
            </nav>
          )}
        </section>

        <AdSlot
          slot={import.meta.env.VITE_ADSENSE_SLOT_DETAIL as string | undefined}
          className="mt-10"
        />
      </main>

      <Footer backLink mobileBar="none" />
    </div>
  );
}

/** Hub de guias (`/guias/`): lista os guias publicados pela curadoria. */
export function GuidesHubPage() {
  usePageMeta({
    title: GUIDES_HUB.title,
    description: GUIDES_HUB.description,
    canonical: `${window.location.origin}${GUIDES_HUB_PATH}`,
    image: `${window.location.origin}/share/home.jpg`,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
  });

  return (
    <div className="min-h-[100dvh] bg-gray-50 flex flex-col dark:bg-slate-950">
      <GuideHeader />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 focus:outline-none sm:px-6 sm:py-8"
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
              Guias
            </li>
          </ol>
        </nav>

        <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl dark:text-slate-100">
          {GUIDES_HUB.h1}
        </h1>
        <p className="mt-2 text-base leading-relaxed text-gray-600 dark:text-slate-300">
          {GUIDES_HUB.intro}
        </p>

        <ul className="mt-8 flex flex-col gap-4">
          {GUIDES.map((guide) => (
            <li key={guide.slug}>
              <Link
                to={guidePath(guide.slug)}
                className="block rounded-2xl border border-gray-100 bg-white p-5 shadow-sm transition-colors hover:border-sky-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-600"
              >
                <span className="flex items-start gap-3">
                  <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-lg font-bold text-gray-900 dark:text-slate-100">
                      {guide.title}
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-gray-600 dark:text-slate-300">
                      {guide.description}
                    </span>
                    <span className="mt-2 block text-xs text-gray-500 dark:text-slate-400">
                      <time dateTime={guide.updated}>Atualizado em {formatUpdated(guide.updated)}</time>
                    </span>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>

      <Footer backLink mobileBar="none" />
    </div>
  );
}
