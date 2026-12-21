import { useState } from 'react';
import { ExternalLink, ImageOff, ZoomIn } from 'lucide-react';

import type { EventDetail } from '../../types';
import { SECONDARY_BUTTON, thumbnailUrl } from '../../utils';
import { Dialog } from '../Dialog';

/** O que veio do Instagram, para conferir sem sair do painel. Só arquivos locais. */
export function SourcePanel({ detail }: { detail: EventDetail }) {
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const url = failed ? null : thumbnailUrl(detail.thumbnail);

  return (
    <div className="space-y-3">
      {url ? (
        <button
          type="button"
          onClick={() => setZoomed(true)}
          className="relative block w-full overflow-hidden rounded-lg bg-slate-200"
        >
          <img
            src={url}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
            className="max-h-[65dvh] w-full object-contain"
          />
          <span className="absolute bottom-2 right-2 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-950/70 text-white">
            <ZoomIn aria-hidden="true" className="h-5 w-5" />
            <span className="sr-only">Ampliar imagem do post</span>
          </span>
        </button>
      ) : (
        <p className="flex items-center gap-2 rounded-lg bg-slate-100 p-3 text-sm text-slate-700">
          <ImageOff aria-hidden="true" className="h-5 w-5 shrink-0" />
          Sem imagem na coleta.
        </p>
      )}

      {detail.sourceUrl ? (
        <a
          href={detail.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`${SECONDARY_BUTTON} w-full max-xl:hidden`}
        >
          Abrir no Instagram
          <ExternalLink aria-hidden="true" className="h-4 w-4" />
          <span className="sr-only">(abre em nova aba)</span>
        </a>
      ) : null}

      <div>
        <h3 className="text-sm font-semibold text-slate-800">Texto da coleta</h3>
        <p className="mt-1 whitespace-pre-wrap break-words text-base text-slate-800">
          {detail.original.description || '(vazio)'}
        </p>
      </div>

      {zoomed && url ? (
        <Dialog title="Imagem do post" size="lg" onClose={() => setZoomed(false)}>
          <img
            src={url}
            alt={`Imagem do post de ${detail.title || 'evento sem título'}`}
            className="mx-auto max-h-[75dvh] w-auto max-w-full object-contain"
          />
        </Dialog>
      ) : null}
    </div>
  );
}
