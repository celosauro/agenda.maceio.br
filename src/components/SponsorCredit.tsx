import type { EventSponsor, PresenterCredit as PresenterCreditType } from '../types/sponsor';
import { SponsorBadge } from './SponsorBadge';

/**
 * Selo + crédito na página do evento. O link é patrocinado de verdade:
 * `rel="sponsored"`, UTM já embutida na URL e abertura em nova aba.
 */
export function SponsorCredit({ sponsor }: { sponsor: EventSponsor }) {
  return (
    <p className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-700 dark:text-slate-300">
      <SponsorBadge />
      <span>
        Conteúdo patrocinado por{' '}
        <a
          href={sponsor.url}
          target="_blank"
          rel="sponsored noopener noreferrer"
          className="inline-flex min-h-11 items-center font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-700 dark:text-amber-200 dark:hover:text-amber-100"
        >
          {sponsor.name}
        </a>
      </span>
    </p>
  );
}

/** Linha fina de apresentador exibida depois da listagem. */
export function PresenterCredit({ presenter }: { presenter: PresenterCreditType }) {
  return (
    <p className="mt-5 text-xs text-gray-500 dark:text-slate-400">
      Oferecimento:{' '}
      <a
        href={presenter.url}
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="inline-flex min-h-11 items-center font-medium text-gray-700 underline underline-offset-2 hover:text-sky-700 dark:text-slate-300 dark:hover:text-sky-300"
      >
        {presenter.name}
      </a>
    </p>
  );
}
