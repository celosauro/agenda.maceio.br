import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';

import { ApiClientError, isAbortError } from '../api';
import { DANGER_SOLID_BUTTON, SECONDARY_BUTTON } from '../utils';
import { Dialog } from './Dialog';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  busyLabel?: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
  onReload?: () => void;
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  busyLabel = 'Aguarde…',
  onConfirm,
  onClose,
  onReload,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [conflict, setConflict] = useState(false);

  async function handleConfirm() {
    setBusy(true);
    setError(null);
    setWarnings([]);
    setConflict(false);
    try {
      await onConfirm();
    } catch (caught) {
      if (isAbortError(caught)) return;
      if (caught instanceof ApiClientError) {
        setError(caught.message);
        setWarnings(caught.warnings);
        setConflict(caught.status === 409);
      } else {
        setError('Não foi possível concluir a operação.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} description={description} onClose={onClose}>
      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          <p className="flex items-start gap-2">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </p>
          {warnings.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-6">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
          {conflict && onReload ? (
            <button type="button" onClick={onReload} className={`${SECONDARY_BUTTON} mt-3`}>
              Recarregar dados
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={SECONDARY_BUTTON} data-autofocus>
          Cancelar
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={busy}
          className={DANGER_SOLID_BUTTON}
        >
          {busy ? busyLabel : confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
