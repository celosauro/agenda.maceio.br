import { Link } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import { GUIDES, guidePath } from '../utils/guides';

/**
 * Bloco editorial da home: guias originais da curadoria. Dá à página inicial
 * texto próprio e links internos estáveis, além de ser a porta de entrada da
 * seção /guias/ para quem chega pela agenda.
 */
export function GuidesSection() {
  if (GUIDES.length === 0) return null;

  return (
    <section aria-labelledby="guias-heading" className="mt-10">
      <div className="mb-4 flex items-center gap-2">
        <span className="h-6 w-1 rounded-full bg-gradient-to-b from-sky-400 to-sky-600" />
        <h2 id="guias-heading" className="text-lg font-bold text-gray-900 dark:text-slate-100">
          Guias da Agenda
        </h2>
      </div>
      <p className="mb-4 max-w-3xl text-sm leading-relaxed text-gray-600 dark:text-slate-300">
        Roteiros e dicas escritos pela nossa curadoria para você aproveitar Maceió além da
        agenda: o que fazer no mês, onde ouvir cada ritmo e como montar seu passeio cultural.
      </p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {GUIDES.map((guide) => (
          <li key={guide.slug}>
            <Link
              to={guidePath(guide.slug)}
              className="flex h-full min-h-11 items-start gap-3 rounded-xl border border-gray-100 bg-white p-4 shadow-sm transition-colors hover:border-sky-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-600"
            >
              <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-sm font-bold text-gray-900 dark:text-slate-100">
                  {guide.title}
                </span>
                <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-gray-500 dark:text-slate-400">
                  {guide.description}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
