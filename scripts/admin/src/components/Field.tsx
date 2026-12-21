import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

import { LABEL_CLASS, TEXT_BUTTON, controlClass, describedBy } from '../utils';

interface ControlProps {
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
  className: string;
}

interface FieldProps {
  id: string;
  label: string;
  error?: string;
  /** Só para o que evita erro; o rótulo já diz o resto. */
  hint?: ReactNode;
  /** Valor da coleta e como voltar a ele; aparece só quando o campo difere. */
  original?: { changed: boolean; text?: string; onReset: () => void };
  children: (control: ControlProps) => ReactNode;
}

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-sm font-medium text-red-700">
      {message}
    </p>
  );
}

export function ResetButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={TEXT_BUTTON}>
      <RotateCcw aria-hidden="true" className="h-4 w-4" />
      Usar original<span className="sr-only"> para {label}</span>
    </button>
  );
}

/** Rótulo, erro, dica e “Usar original” em volta de um controle. */
export function Field({ id, label, error, hint, original, children }: FieldProps) {
  const changed = original?.changed ?? false;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const originalId = `${id}-original`;

  return (
    <div className="min-w-0">
      <label htmlFor={id} className={LABEL_CLASS}>
        {label}
      </label>
      <div className="mt-1">
        {children({
          id,
          'aria-invalid': error ? true : undefined,
          'aria-describedby': describedBy(
            error && errorId,
            Boolean(hint) && hintId,
            changed && original?.text !== undefined && originalId,
          ),
          className: controlClass(Boolean(error)),
        })}
      </div>
      <FieldError id={errorId} message={error} />
      {hint ? (
        <div id={hintId} className="mt-1 text-xs text-slate-600">
          {hint}
        </div>
      ) : null}
      {changed && original ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          {original.text !== undefined ? (
            <p id={originalId} className="min-w-0 break-words text-xs text-slate-600">
              Original: {original.text || '(vazio)'}
            </p>
          ) : (
            <span />
          )}
          <ResetButton
            label={label.toLowerCase()}
            onClick={() => {
              original.onReset();
              // O botão some junto com a diferença; o foco volta ao campo.
              document.getElementById(id)?.focus();
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
