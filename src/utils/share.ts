import { showToast } from './toast';

/**
 * Compartilha um evento usando a Web Share API quando disponível
 * (mobile), com fallback para copiar o link + toast.
 * Cancelamentos do usuário (AbortError) são ignorados silenciosamente.
 */
export async function shareEvent(options: { title: string; url: string }): Promise<void> {
  const { title, url } = options;

  try {
    if (navigator.share) {
      await navigator.share({
        title,
        text: `Confira este evento: ${title}`,
        url,
      });
      return;
    }

    await navigator.clipboard.writeText(url);
    showToast('Link copiado para a área de transferência!');
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    showToast('Não foi possível compartilhar agora.');
  }
}
