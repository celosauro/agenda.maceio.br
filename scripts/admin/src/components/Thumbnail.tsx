import { useState } from 'react';
import { ImageOff } from 'lucide-react';

import { thumbnailUrl } from '../utils';

/** Miniatura decorativa: o título ao lado já identifica o evento. */
export function Thumbnail({ src, className }: { src: string; className: string }) {
  const [failed, setFailed] = useState(false);
  const url = thumbnailUrl(src);
  if (!url || failed) {
    return (
      <span
        aria-hidden="true"
        className={`flex shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-500 ${className}`}
      >
        <ImageOff className="h-5 w-5" />
      </span>
    );
  }
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`shrink-0 rounded-lg bg-slate-200 object-cover ${className}`}
    />
  );
}
