/**
 * Tokens e conteúdo dos kits de divulgação da Agenda Maceió.
 *
 * Cada kit é uma direção de arte completa (social + impresso). Os valores da
 * paleta espelham `src/index.css` e `scripts/lib/share-theme.mjs` para manter
 * a campanha alinhada ao site e aos cards de compartilhamento.
 */

import { COLORS } from './share-theme.mjs';

export const SITE_URL = 'https://agenda.maceio.br';
export const DISPLAY_URL = 'agenda.maceio.br';

/** QR social é compartilhado por feed, story, X e WhatsApp. */
export const QR_URLS = {
  social: `${SITE_URL}/?utm_source=qr&utm_medium=social&utm_campaign=divulgacao`,
  flyer: `${SITE_URL}/?utm_source=qr&utm_medium=flyer&utm_campaign=divulgacao`,
  cartao: `${SITE_URL}/?utm_source=qr&utm_medium=cartao&utm_campaign=divulgacao`,
  cartaz: `${SITE_URL}/?utm_source=qr&utm_medium=cartaz&utm_campaign=divulgacao`,
};

export const CATEGORIES = [
  'Shows',
  'Samba',
  'Pagode',
  'Forró',
  'Teatro',
  'Festivais',
  'Stand-up',
  'Exposições',
  'Cinema',
  'Dança',
  'Barzinhos',
];

export const EYEBROW = 'AGENDA CULTURAL • MACEIÓ';
export const QR_LABEL = 'APONTE A CÂMERA';
export const QR_DARK = '#0F172A';
export const QR_LIGHT = '#FFFFFF';

export const SOCIAL = {
  feed: { width: 1080, height: 1350, qr: 260 },
  instagramFeed: { width: 1080, height: 1440, qr: 300 },
  story: { width: 1080, height: 1920, qr: 300 },
  x: { width: 1600, height: 900, qr: 270 },
  whatsappStatus: { width: 1080, height: 1920, qr: 300 },
  whatsappPost: { width: 1080, height: 1080, qr: 260 },
};

/**
 * Os impressos usam uma arte-base em px (proporção A) e são renderizados em
 * PNG/PDF nos tamanhos físicos finais. O A4 serve de base para o A3.
 */
export const PRINT = {
  flyer: {
    designWidth: 1240,
    designHeight: 1759,
    pngWidth: 1748,
    pngHeight: 2480,
    pdfWidth: '148mm',
    pdfHeight: '210mm',
    qr: 300,
  },
  a6: {
    designWidth: 620,
    designHeight: 874,
    pngWidth: 1240,
    pngHeight: 1748,
    pdfWidth: '105mm',
    pdfHeight: '148mm',
    qr: 212,
  },
  posterA4: {
    designWidth: 1240,
    designHeight: 1754,
    pngWidth: 2480,
    pngHeight: 3508,
    pdfWidth: '210mm',
    pdfHeight: '297mm',
    qr: 292,
  },
  posterA3: {
    designWidth: 1240,
    designHeight: 1754,
    pngWidth: 3508,
    pngHeight: 4961,
    pdfWidth: '297mm',
    pdfHeight: '420mm',
    qr: 292,
  },
};

export const KITS = [
  {
    id: 'kit-1-coral-editorial',
    name: 'Coral Editorial',
    headline: ['Maceió tem', 'agenda.'],
    headlineSize: 152,
    headlineAccent: null,
    subhead: 'Shows, teatro, festivais e tudo o que rola na cidade.',
    printHeadline: ['Maceió', 'tem agenda.'],
    printHeadlineSize: 158,
    printSubhead: 'Shows, teatro, festivais, stand-up e muito mais.',
    theme: {
      bg: COLORS.coral,
      bgDeep: COLORS.coralDeep,
      bgAccent: 'rgba(253, 164, 175, 0.26)',
      glow: 'rgba(245, 158, 11, 0.22)',
      text: COLORS.white,
      muted: COLORS.rose100,
      accent: COLORS.amber,
      accentText: COLORS.coralDeep,
      panel: COLORS.white,
      panelBorder: 'rgba(255, 255, 255, 0.45)',
      panelText: COLORS.ink,
      panelMuted: COLORS.slate600,
      panelLabel: COLORS.coral,
      chipBg: 'rgba(255, 255, 255, 0.12)',
      chipBorder: 'rgba(255, 255, 255, 0.28)',
      chipText: COLORS.white,
      frame: 'rgba(255, 255, 255, 0.28)',
      wave: 'rgba(255, 255, 255, 0.10)',
      sun: COLORS.amber,
      sunSoft: 'rgba(245, 158, 11, 0.20)',
      wordmark: {
        agenda: COLORS.white,
        maceio: COLORS.white,
        dot: COLORS.amber,
        wave: COLORS.white,
        markBg: COLORS.white,
        markWave: COLORS.coral,
        markSun: COLORS.amber,
      },
    },
  },
  {
    id: 'kit-2-noite-de-maceio',
    name: 'Noite de Maceió',
    headline: ['O que rola', 'em Maceió?'],
    headlineSize: 140,
    headlineAccent: 1,
    subhead: 'Descubra a agenda cultural da cidade — shows, teatro, festivais e mais.',
    printHeadline: ['O que rola', 'em Maceió?'],
    printHeadlineSize: 150,
    printSubhead: 'A agenda cultural da cidade em um só lugar.',
    theme: {
      bg: COLORS.ink,
      bgDeep: '#020617',
      bgAccent: 'rgba(225, 29, 72, 0.28)',
      glow: 'rgba(245, 158, 11, 0.16)',
      text: COLORS.white,
      muted: '#CBD5E1',
      accent: COLORS.coralLight,
      accentText: COLORS.coralDeep,
      panel: COLORS.cream,
      panelBorder: 'rgba(253, 164, 175, 0.55)',
      panelText: COLORS.ink,
      panelMuted: COLORS.slate600,
      panelLabel: COLORS.coral,
      chipBg: 'rgba(255, 255, 255, 0.07)',
      chipBorder: 'rgba(255, 255, 255, 0.18)',
      chipText: '#E2E8F0',
      frame: 'rgba(255, 255, 255, 0.14)',
      wave: 'rgba(225, 29, 72, 0.22)',
      sun: COLORS.amber,
      sunSoft: 'rgba(245, 158, 11, 0.14)',
      wordmark: {
        agenda: COLORS.white,
        maceio: COLORS.coralLight,
        dot: COLORS.amberLight,
        wave: COLORS.coralLight,
        markBg: COLORS.coral,
        markWave: COLORS.white,
        markSun: COLORS.amber,
      },
    },
  },
  {
    id: 'kit-3-cream-minimal',
    name: 'Cream Minimal',
    headline: ['Leve Maceió', 'no bolso.'],
    headlineSize: 144,
    headlineAccent: 1,
    subhead: 'Escaneie e veja o que rola hoje na cidade.',
    printHeadline: ['Leve Maceió', 'no bolso.'],
    printHeadlineSize: 154,
    printSubhead: 'A agenda cultural da cidade, sempre à mão.',
    theme: {
      bg: COLORS.cream,
      bgDeep: '#F5EBDD',
      bgAccent: 'rgba(225, 29, 72, 0.06)',
      glow: 'rgba(245, 158, 11, 0.12)',
      text: COLORS.ink,
      muted: COLORS.slate600,
      accent: COLORS.coral,
      accentText: COLORS.white,
      panel: COLORS.white,
      panelBorder: COLORS.rose200,
      panelText: COLORS.ink,
      panelMuted: COLORS.slate600,
      panelLabel: COLORS.coral,
      chipBg: COLORS.white,
      chipBorder: COLORS.rose200,
      chipText: COLORS.ink,
      frame: COLORS.rose200,
      wave: 'rgba(225, 29, 72, 0.07)',
      sun: COLORS.amber,
      sunSoft: 'rgba(245, 158, 11, 0.14)',
      wordmark: {
        agenda: COLORS.ink,
        maceio: COLORS.coral,
        dot: COLORS.amber,
        wave: COLORS.coral,
        markBg: COLORS.coral,
        markWave: COLORS.white,
        markSun: COLORS.amber,
      },
    },
  },
];

export function kitById(id) {
  return KITS.find((kit) => kit.id === id) ?? null;
}
