import { Link } from 'react-router-dom';
import { ArrowRight, MapPin } from 'lucide-react';
import type { Venue } from '../utils/venues';

interface VenueSearchResultCardProps {
  venue: Venue;
}

/**
 * Resultado de local na busca. A página canônica só existe com 2+ eventos;
 * abaixo disso o link cai no filtro `?local=<slug>` da home.
 */
export function VenueSearchResultCard({ venue }: VenueSearchResultCardProps) {
  const href = venue.path ?? `/?local=${venue.slug}`;
  const actionLabel = venue.hasPage ? 'Ver programação' : 'Ver eventos';

  // O nome, o @ e a linha de meta ocupam alturas fixas (uma linha cada). Assim
  // todos os cards da busca têm o mesmo tamanho, mesmo quando o local não tem
  // Instagram ou o endereço é mais longo que a largura disponível.
  const meta = `${venue.eventCount} ${
    venue.eventCount === 1 ? 'evento futuro' : 'eventos futuros'
  }${venue.address ? ` · ${venue.address}` : ''}`;

  return (
    <article className="h-full rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-4 shadow-sm dark:border-sky-900/60 dark:from-sky-950/40 dark:to-slate-900">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div
          className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl bg-sky-500 text-white shadow-sm"
          aria-hidden="true"
        >
          <MapPin className="h-6 w-6" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-sky-700 dark:text-sky-300">
            Local
          </p>
          <h3 className="mt-0.5 truncate text-lg font-bold text-gray-900 dark:text-slate-100">
            {venue.name}
          </h3>
          {/* Linha de altura fixa para o @: o card mantém o mesmo tamanho com ou
              sem Instagram, e o link ocupa os 44 px de alvo de toque inteiros. */}
          <div className="flex h-11 items-center">
            {venue.instagram && (
              <a
                href={`https://www.instagram.com/${venue.instagram}/`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 min-w-0 items-center text-xs font-semibold text-sky-700 hover:underline dark:text-sky-300"
              >
                <span className="truncate">@{venue.instagram}</span>
              </a>
            )}
          </div>
          <p className="truncate text-xs text-gray-500 dark:text-slate-400" title={meta}>
            {meta}
          </p>
        </div>

        <Link
          to={href}
          aria-label={`${actionLabel} de ${venue.name}`}
          className="inline-flex min-h-11 w-full flex-shrink-0 items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-semibold text-white transition-colors hover:bg-sky-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 sm:w-auto dark:focus-visible:ring-offset-slate-950"
        >
          {actionLabel}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
