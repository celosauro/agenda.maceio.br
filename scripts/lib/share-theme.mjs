/**
 * Tokens visuais das mídias de compartilhamento.
 *
 * São os mesmos valores usados pela UI (paleta coral-sunset + neutros do app).
 * A categoria usa hex porque o share é gerado fora do Tailwind; o mapa abaixo
 * espelha as cores de `CATEGORY_CONFIG` em `src/types/event.ts`.
 */

/** Cards de evento/fallback: formato largo para Facebook/X/LinkedIn. */
export const SHARE_WIDTH = 1200;
export const SHARE_HEIGHT = 630;

/** Card da home: quadrado para sobreviver ao thumbnail 1:1 do WhatsApp. */
export const HOME_SHARE_WIDTH = 1200;
export const HOME_SHARE_HEIGHT = 1200;

export const SHARE_JPEG_QUALITY = 82;
export const SHARE_MAX_BYTES = 300 * 1024;
/**
 * Suba esta versão sempre que o desenho do card mudar (cache de OG) e rode
 * `npm run share:static-og` para atualizar o fallback public/og-image.png.
 */
export const SHARE_TEMPLATE_VERSION = '2026-12-03-2';

export const COLORS = {
  coral: '#E11D48',
  coralDark: '#9F1239',
  coralDeep: '#881337',
  coralLight: '#FDA4AF',
  rose50: '#FFF1F2',
  rose100: '#FFE4E6',
  rose200: '#FECDD3',
  amber: '#F59E0B',
  amberLight: '#FCD34D',
  ink: '#0F172A',
  slate600: '#475569',
  slate500: '#64748B',
  slate400: '#94A3B8',
  slate200: '#E2E8F0',
  slate100: '#F1F5F9',
  paper: '#F8FAFC',
  white: '#FFFFFF',
  cream: '#FFFBF5',
};

export const CATEGORY_THEME = {
  SHOW: { bg: '#FECDD3', text: '#881337', solid: '#E11D48', label: 'Show' },
  SAMBA: { bg: '#A7F3D0', text: '#064E3B', solid: '#059669', label: 'Samba' },
  PAGODE: { bg: '#99F6E4', text: '#134E4A', solid: '#0D9488', label: 'Pagode' },
  FORRO: { bg: '#FECACA', text: '#7F1D1D', solid: '#DC2626', label: 'Forró' },
  TEATRO: { bg: '#E9D5FF', text: '#4C1D95', solid: '#7C3AED', label: 'Teatro' },
  FESTIVAL: { bg: '#FED7AA', text: '#7C2D12', solid: '#EA580C', label: 'Festival' },
  STANDUP: { bg: '#FEF08A', text: '#713F12', solid: '#CA8A04', label: 'Stand-up' },
  EXPOSICAO: { bg: '#C7D2FE', text: '#312E81', solid: '#4F46E5', label: 'Exposição' },
  CINEMA: { bg: '#E2E8F0', text: '#0F172A', solid: '#334155', label: 'Cinema' },
  DANCA: { bg: '#F5D0FE', text: '#701A75', solid: '#C026D3', label: 'Dança' },
  BARZINHO: { bg: '#FDE68A', text: '#78350F', solid: '#D97706', label: 'Barzinho' },
  NATAL: { bg: '#BBF7D0', text: '#14532D', solid: '#16A34A', label: 'Natal' },
  GOSPEL: { bg: '#BAE6FD', text: '#0C4A6E', solid: '#0284C7', label: 'Gospel' },
};

export function categoryTheme(category) {
  return (
    CATEGORY_THEME[category] || {
      bg: COLORS.rose100,
      text: COLORS.coralDeep,
      solid: COLORS.coral,
      label: category || 'Evento',
    }
  );
}

export const FONT_FILES = {
  400: 'inter-latin-400-normal.woff',
  600: 'inter-latin-600-normal.woff',
  700: 'inter-latin-700-normal.woff',
  800: 'inter-latin-800-normal.woff',
  900: 'inter-latin-900-normal.woff',
};
