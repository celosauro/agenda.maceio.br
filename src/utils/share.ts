import { showToast } from './toast';

const SHARE_VERSION =
  (import.meta.env.VITE_SHARE_VERSION as string | undefined)?.trim() || '1';

interface ShareEventOptions {
  title: string;
  url: string;
  imageUrl?: string;
  text?: string;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/**
 * Adiciona a versão do build à URL compartilhada. WhatsApp/Facebook/X guardam
 * o preview por URL; sem isso, o og:image novo continua atrás do cache antigo.
 */
export function withShareVersion(url: string): string {
  try {
    const parsed = new URL(url, window.location.origin);
    parsed.searchParams.set('v', SHARE_VERSION);
    return parsed.toString();
  } catch {
    return url;
  }
}

/** URL estável do card de evento (alias gerado no build). */
export function eventShareImageUrl(slug: string): string {
  return `${window.location.origin}/share/evento/${encodeURIComponent(slug)}.jpg`;
}

/** URL estável do card da home (alias gerado no build). */
export function homeShareImageUrl(): string {
  return `${window.location.origin}/share/home.jpg`;
}

async function fetchShareImage(imageUrl: string): Promise<File | null> {
  try {
    const response = await fetch(imageUrl, {
      credentials: 'omit',
      cache: 'no-cache',
    });
    if (!response.ok) return null;

    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) return null;

    const extension = blob.type === 'image/png' ? 'png' : 'jpg';
    return new File([blob], `agenda-maceio.${extension}`, { type: blob.type });
  } catch {
    return null;
  }
}

/**
 * Compartilha um evento usando a Web Share API.
 *
 * Mobile: tenta enviar o JPEG do card como arquivo (Web Share Level 2), o que
 * ignora o cache de OG do WhatsApp/Facebook. Se o aparelho não aceitar arquivos,
 * cai para o link versionado. Desktop/sem Web Share: copia o link + toast.
 *
 * Cancelamentos do usuário (AbortError) são ignorados silenciosamente.
 */
export async function shareEvent(options: ShareEventOptions): Promise<void> {
  const { title, url, imageUrl, text = `Confira este evento: ${title}` } = options;
  const shareUrl = withShareVersion(url);
  const versionedImageUrl = imageUrl ? withShareVersion(imageUrl) : null;

  try {
    if (
      versionedImageUrl &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function'
    ) {
      const file = await fetchShareImage(versionedImageUrl);
      if (file && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title,
            text: `${text}\n${shareUrl}`,
            files: [file],
          });
          return;
        } catch (error) {
          if (isAbortError(error)) return;
          // Arquivo não aceito nesta plataforma: tenta o link versionado.
        }
      }
    }

    if (navigator.share) {
      await navigator.share({ title, text, url: shareUrl });
      return;
    }

    await navigator.clipboard.writeText(shareUrl);
    showToast('Link copiado para a área de transferência!');
  } catch (error) {
    if (isAbortError(error)) return;
    showToast('Não foi possível compartilhar agora.');
  }
}
