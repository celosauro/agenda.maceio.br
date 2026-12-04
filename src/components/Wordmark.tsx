interface WordmarkProps {
  /** Empilhado para telas compactas; horizontal para o header em telas maiores. */
  variant?: 'horizontal' | 'stacked';
  tone?: 'default' | 'inverse';
  className?: string;
}

const TONES = {
  default: {
    agenda: 'text-slate-900 dark:text-white',
    maceio: 'text-sky-500 dark:text-sky-400',
    dot: 'bg-amber-500',
  },
  inverse: {
    agenda: 'text-white',
    maceio: 'text-sky-400',
    dot: 'bg-amber-400',
  },
} as const;

/**
 * O “sol” substitui o ponto depois de “agenda”.
 * Fica absoluto para não alterar o ritmo horizontal da palavra.
 */
function SunDot({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute right-0 top-[0.02em] h-[0.16em] w-[0.16em] rounded-full ${className}`}
    />
  );
}

/**
 * Assinatura da marca: “agenda Maceió”.
 *
 * - `stacked`: duas linhas, com a onda sublinhando “Maceió” (mobile, OG, materiais).
 * - `horizontal`: uma linha, para o header e o rodapé.
 *
 * O espaçamento vertical do stacked usa `mt-[0.15em]` para o descendente do “g”
 * não encostar no “M” de “Maceió”.
 */
export function Wordmark({
  variant = 'horizontal',
  tone = 'default',
  className = '',
}: WordmarkProps) {
  const colors = TONES[tone];
  const base = `inline-flex font-extrabold leading-none tracking-[-0.045em] ${className}`;

  if (variant === 'stacked') {
    return (
      <span role="img" aria-label="Agenda Maceió" className={`${base} flex-col items-start`}>
        <span className={`relative pr-[0.18em] ${colors.agenda}`}>
          agenda
          <SunDot className={colors.dot} />
        </span>
        <span className={`relative mt-[0.15em] ${colors.maceio}`}>
          Maceió
          <svg
            viewBox="0 0 120 8"
            preserveAspectRatio="none"
            className="absolute -bottom-[0.24em] left-0 h-[0.24em] w-full"
            aria-hidden="true"
          >
            <path
              d="M1 5q7-6 14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0"
              stroke="currentColor"
              strokeWidth="2.4"
              fill="none"
              strokeLinecap="round"
            />
          </svg>
        </span>
      </span>
    );
  }

  return (
    <span role="img" aria-label="Agenda Maceió" className={`${base} items-baseline`}>
      <span className={colors.agenda}>agenda</span>
      <span className={`relative ml-[0.34em] inline-block ${colors.maceio}`}>
        Maceió
        <svg
          viewBox="0 0 120 8"
          preserveAspectRatio="none"
          className="absolute -bottom-[0.22em] left-0 h-[0.22em] w-full"
          aria-hidden="true"
        >
          <path
            d="M1 5q7-6 14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0"
            stroke="currentColor"
            strokeWidth="2.4"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      </span>
    </span>
  );
}

/** Ícone companheiro (favicon / app / rodapé). */
export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="16" fill="currentColor" />
      <circle cx="45" cy="19" r="6" fill="#F59E0B" />
      <path
        d="M14 32q6.5-7 13 0t13 0t10 0"
        stroke="#fff"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M14 43q6.5-7 13 0t13 0t10 0"
        stroke="#fff"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
        opacity=".55"
      />
    </svg>
  );
}
