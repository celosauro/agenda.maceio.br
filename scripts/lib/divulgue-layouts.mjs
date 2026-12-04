/**
 * Composições dos kits de divulgação (social + impresso).
 *
 * Tudo é feito em HTML/flex para o satori. As artes usam a mesma família de
 * componentes (marca, headline, chips, cartão de QR) e variam apenas pelos
 * tokens de cada kit definidos em `divulgue-theme.mjs`.
 */

import React from 'react';
import QRCode from 'qrcode';

import {
  CATEGORIES,
  DISPLAY_URL,
  EYEBROW,
  QR_DARK,
  QR_LABEL,
  QR_LIGHT,
  QR_URLS,
  SOCIAL,
} from './divulgue-theme.mjs';

const h = React.createElement;

function svgDataUri(svg) {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

/** Gera o SVG do QR uma única vez por destino; os layouts só redimensionam. */
export async function buildQrDataUris() {
  const entries = await Promise.all(
    Object.entries(QR_URLS).map(async ([key, url]) => {
      const svg = await QRCode.toString(url, {
        type: 'svg',
        errorCorrectionLevel: 'H',
        margin: 4,
        width: 720,
        color: { dark: QR_DARK, light: QR_LIGHT },
      });
      return [key, svgDataUri(svg)];
    }),
  );

  return Object.fromEntries(entries);
}

function underlineSvg(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="8" viewBox="0 0 120 8" preserveAspectRatio="none"><path d="M1 5q7-6 14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/></svg>`;
}

function brandMarkSvg(theme) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${theme.markBg}"/><circle cx="45" cy="19" r="6" fill="${theme.markSun}"/><path d="M14 32q6.5-7 13 0t13 0t10 0" stroke="${theme.markWave}" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M14 43q6.5-7 13 0t13 0t10 0" stroke="${theme.markWave}" stroke-width="4" fill="none" stroke-linecap="round" opacity=".55"/></svg>`;
}

function waveSvg(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="400" viewBox="0 0 1600 400" preserveAspectRatio="none"><path d="M0 92 Q100 20 200 92 T400 92 T600 92 T800 92 T1000 92 T1200 92 T1400 92 T1600 92 V400 H0 Z" fill="${color}"/></svg>`;
}

function glowSvg(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900"><defs><radialGradient id="g"><stop offset="0" stop-color="${color}" stop-opacity="0.95"/><stop offset="0.55" stop-color="${color}" stop-opacity="0.35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs><circle cx="450" cy="450" r="450" fill="url(#g)"/></svg>`;
}

function brandWordmark({ theme, size, variant = 'horizontal' }) {
  const dot = Math.round(size * 0.15);
  const wave = h('img', {
    src: svgDataUri(underlineSvg(theme.wave)),
    width: Math.round(size * 3.1),
    height: Math.max(4, Math.round(size * 0.14)),
    style: {
      position: 'absolute',
      left: 0,
      bottom: -Math.max(5, Math.round(size * 0.14)),
      width: Math.round(size * 3.1),
      height: Math.max(4, Math.round(size * 0.14)),
    },
  });

  const agenda = h(
    'div',
    {
      style: {
        display: 'flex',
        position: 'relative',
        paddingRight: dot + 4,
        color: theme.agenda,
        fontSize: size,
        fontWeight: 900,
        lineHeight: 0.9,
        letterSpacing: -Math.round(size * 0.055),
      },
    },
    'agenda',
    h('div', {
      style: {
        position: 'absolute',
        right: 0,
        top: Math.round(size * 0.01),
        width: dot,
        height: dot,
        borderRadius: '50%',
        backgroundColor: theme.dot,
      },
    }),
  );

  const maceio = h(
    'div',
    {
      style: {
        display: 'flex',
        position: 'relative',
        color: theme.maceio,
        fontSize: size,
        fontWeight: 900,
        lineHeight: 0.9,
        letterSpacing: -Math.round(size * 0.055),
      },
    },
    'Maceió',
    wave,
  );

  if (variant === 'stacked') {
    return h(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: Math.round(size * 0.14),
        },
      },
      agenda,
      maceio,
    );
  }

  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'baseline',
        gap: Math.round(size * 0.26),
      },
    },
    agenda,
    maceio,
  );
}

function brandLockup({ kit, size, variant = 'horizontal' }) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: Math.round(size * 0.34),
      },
    },
    h('img', {
      src: svgDataUri(brandMarkSvg(kit.theme.wordmark)),
      width: Math.round(size * 1.05),
      height: Math.round(size * 1.05),
    }),
    brandWordmark({ theme: kit.theme.wordmark, size, variant }),
  );
}

function background({ kit, width, height, frame = false }) {
  const t = kit.theme;

  return [
    h('div', {
      key: 'bg',
      style: {
        position: 'absolute',
        left: 0,
        top: 0,
        width,
        height,
        backgroundColor: t.bg,
      },
    }),
    h('img', {
      key: 'glow-a',
      src: svgDataUri(glowSvg(t.bgAccent)),
      width: Math.round(width * 0.85),
      height: Math.round(width * 0.85),
      style: {
        position: 'absolute',
        right: -Math.round(width * 0.26),
        top: -Math.round(width * 0.34),
        width: Math.round(width * 0.85),
        height: Math.round(width * 0.85),
      },
    }),
    h('img', {
      key: 'glow-b',
      src: svgDataUri(glowSvg(t.glow)),
      width: Math.round(width * 0.7),
      height: Math.round(width * 0.7),
      style: {
        position: 'absolute',
        left: -Math.round(width * 0.22),
        bottom: -Math.round(width * 0.3),
        width: Math.round(width * 0.7),
        height: Math.round(width * 0.7),
      },
    }),
    h('img', {
      key: 'wave',
      src: svgDataUri(waveSvg(t.wave)),
      width,
      height: Math.round(height * 0.3),
      style: {
        position: 'absolute',
        left: 0,
        bottom: 0,
        width,
        height: Math.round(height * 0.3),
        opacity: 0.85,
      },
    }),
    ...(frame
      ? [
          h('div', {
            key: 'frame',
            style: {
              position: 'absolute',
              left: 26,
              top: 26,
              width: width - 52,
              height: height - 52,
              border: `2px solid ${t.frame}`,
              borderRadius: 10,
            },
          }),
        ]
      : []),
  ];
}

function sun({ kit, size, top, right, ring = false }) {
  const t = kit.theme;

  return h(
    'div',
    {
      style: {
        position: 'absolute',
        top,
        right,
        width: size,
        height: size,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: ring ? `2px solid ${t.frame}` : '0px solid transparent',
        backgroundColor: ring ? 'transparent' : t.sunSoft,
      },
    },
    h('div', {
      style: {
        width: Math.round(size * 0.28),
        height: Math.round(size * 0.28),
        borderRadius: '50%',
        backgroundColor: t.sun,
      },
    }),
  );
}

function eyebrow({ kit, size = 17, color }) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: Math.round(size * 0.7),
        fontSize: size,
        fontWeight: 800,
        letterSpacing: Math.round(size * 0.22),
        color: color || kit.theme.accent,
        textTransform: 'uppercase',
      },
    },
    h('div', {
      style: {
        width: Math.round(size * 2.4),
        height: Math.max(2, Math.round(size * 0.1)),
        backgroundColor: color || kit.theme.accent,
      },
    }),
    EYEBROW,
  );
}

function headline({ kit, size, lines = kit.headline, accent = kit.headlineAccent }) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        flexDirection: 'column',
        fontSize: size,
        fontWeight: 900,
        lineHeight: 0.9,
        letterSpacing: -Math.round(size * 0.055),
        color: kit.theme.text,
      },
    },
    ...lines.map((line, index) =>
      h(
        'div',
        {
          key: line,
          style: {
            display: 'flex',
            color: accent === index ? kit.theme.accent : kit.theme.text,
          },
        },
        line,
      ),
    ),
  );
}

function chip({ kit, label, size }) {
  const t = kit.theme;

  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: Math.round(size * 0.45),
        padding: `${Math.round(size * 0.52)}px ${Math.round(size * 1.05)}px`,
        borderRadius: 999,
        backgroundColor: t.chipBg,
        border: `1px solid ${t.chipBorder}`,
        color: t.chipText,
        fontSize: size,
        fontWeight: 700,
        lineHeight: 1,
      },
    },
    h('div', {
      style: {
        width: Math.max(5, Math.round(size * 0.38)),
        height: Math.max(5, Math.round(size * 0.38)),
        borderRadius: '50%',
        backgroundColor: t.accent,
      },
    }),
    label,
  );
}

function categoryRow({ kit, size, limit = 8 }) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        flexWrap: 'wrap',
        gap: Math.round(size * 0.62),
      },
    },
    ...CATEGORIES.slice(0, limit).map((label) =>
      h(React.Fragment, { key: label }, chip({ kit, label, size })),
    ),
  );
}

function featureRow({ kit, size = 16, width }) {
  const t = kit.theme;
  const items = [
    ['Por data', 'Hoje, amanhã e fim de semana'],
    ['Por categoria', 'Shows, teatro, festivais e mais'],
    ['Por local', 'Encontre perto de você'],
  ];

  return h(
    'div',
    {
      style: {
        display: 'flex',
        gap: Math.round(size * 0.8),
        width,
      },
    },
    ...items.map(([label, note]) =>
      h(
        'div',
        {
          key: label,
          style: {
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            padding: `${Math.round(size * 1.05)}px ${Math.round(size * 1.15)}px`,
            borderRadius: Math.round(size * 1.1),
            backgroundColor: t.chipBg,
            border: `1px solid ${t.chipBorder}`,
            boxSizing: 'border-box',
          },
        },
        h(
          'div',
          {
            style: {
              fontSize: size,
              fontWeight: 800,
              color: t.chipText,
            },
          },
          label,
        ),
        h(
          'div',
          {
            style: {
              marginTop: Math.round(size * 0.25),
              fontSize: Math.round(size * 0.78),
              lineHeight: 1.3,
              color: t.muted,
            },
          },
          note,
        ),
      ),
    ),
  );
}

function tagline({ kit, size = 28, width }) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: Math.round(size * 0.65),
        width,
      },
    },
    h('div', {
      style: {
        width: Math.round(size * 2.2),
        height: Math.max(2, Math.round(size * 0.08)),
        backgroundColor: kit.theme.accent,
      },
    }),
    h(
      'div',
      {
        style: {
          fontSize: size,
          fontWeight: 800,
          letterSpacing: -0.5,
          color: kit.theme.text,
        },
      },
      'A cidade acontece aqui.',
    ),
  );
}

function qrCard({
  kit,
  qr,
  qrSize,
  width,
  height,
  helper,
  layout = 'row',
  scale = 1,
}) {
  const t = kit.theme;
  const pad = Math.round(28 * scale);
  const gap = Math.round(28 * scale);
  const labelSize = Math.round(15 * scale);
  const urlSize = Math.round(34 * scale);
  const helperSize = Math.round(20 * scale);

  if (layout === 'column') {
    return h(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          width,
          height,
          padding: pad,
          boxSizing: 'border-box',
          backgroundColor: t.panel,
          border: `2px solid ${t.panelBorder}`,
          borderRadius: Math.round(34 * scale),
          gap: Math.round(18 * scale),
        },
      },
      h('img', {
        src: qr,
        width: qrSize,
        height: qrSize,
        style: { width: qrSize, height: qrSize },
      }),
      h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: Math.round(5 * scale),
          },
        },
        h(
          'div',
          {
            style: {
              fontSize: labelSize,
              fontWeight: 800,
              letterSpacing: Math.round(2.4 * scale),
              color: t.panelLabel,
              textTransform: 'uppercase',
            },
          },
          QR_LABEL,
        ),
        h(
          'div',
          {
            style: {
              fontSize: urlSize,
              fontWeight: 900,
              letterSpacing: -Math.round(urlSize * 0.03),
              color: t.panelText,
            },
          },
          DISPLAY_URL,
        ),
        h(
          'div',
          {
            style: {
              fontSize: helperSize,
              lineHeight: 1.3,
              color: t.panelMuted,
              textAlign: 'center',
            },
          },
          helper,
        ),
      ),
    );
  }

  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        width,
        height,
        padding: pad,
        boxSizing: 'border-box',
        backgroundColor: t.panel,
        border: `2px solid ${t.panelBorder}`,
        borderRadius: Math.round(34 * scale),
        gap,
      },
    },
    h('img', {
      src: qr,
      width: qrSize,
      height: qrSize,
      style: { width: qrSize, height: qrSize, flexShrink: 0 },
    }),
    h(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: Math.round(7 * scale),
          flex: 1,
          minWidth: 0,
        },
      },
      h(
        'div',
        {
          style: {
            fontSize: labelSize,
            fontWeight: 800,
            letterSpacing: Math.round(2.4 * scale),
            color: t.panelLabel,
            textTransform: 'uppercase',
          },
        },
        QR_LABEL,
      ),
      h(
        'div',
        {
          style: {
            fontSize: urlSize,
            fontWeight: 900,
            letterSpacing: -Math.round(urlSize * 0.03),
            color: t.panelText,
            lineHeight: 1,
          },
        },
        DISPLAY_URL,
      ),
      h(
        'div',
        {
          style: {
            fontSize: helperSize,
            lineHeight: 1.32,
            color: t.panelMuted,
          },
        },
        helper,
      ),
    ),
  );
}

/* --------------------------------------------------------------------------
   Social
   -------------------------------------------------------------------------- */

export function renderFeed(kit, qrs, dims = SOCIAL.feed) {
  const { width, height, qr } = dims;
  const margin = 80;
  const t = kit.theme;
  const headlineSize = kit.headlineSize;

  return h(
    'div',
    {
      style: {
        width,
        height,
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: t.bg,
        fontFamily: 'Inter',
      },
    },
    ...background({ kit, width, height }),
    sun({ kit, size: 360, top: 130, right: -110, ring: true }),
    sun({ kit, size: 64, top: 660, right: 86 }),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 64,
          width: width - margin * 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
      },
      brandLockup({ kit, size: 30 }),
      h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            padding: '10px 18px',
            borderRadius: 999,
            backgroundColor: t.chipBg,
            border: `1px solid ${t.chipBorder}`,
            color: t.chipText,
            fontSize: 14,
            fontWeight: 700,
            letterSpacing: 2,
          },
        },
        'MACEIÓ • AL',
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 238,
          width: width - margin * 2,
          display: 'flex',
          flexDirection: 'column',
        },
      },
      eyebrow({ kit, size: 17 }),
      h('div', { style: { display: 'flex', marginTop: 28 } }, headline({ kit, size: headlineSize })),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 34,
            width: 680,
            fontSize: 32,
            lineHeight: 1.32,
            fontWeight: 500,
            color: t.muted,
          },
        },
        kit.subhead,
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 40 } },
        categoryRow({ kit, size: 17, limit: 6 }),
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 30 } },
        tagline({ kit, size: 24, width: 680 }),
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          bottom: margin,
          width: width - margin * 2,
        },
      },
      qrCard({
        kit,
        qr: qrs.social,
        qrSize: qr,
        width: width - margin * 2,
        height: qr + 60,
        helper: 'Escaneie e descubra o que rola na cidade.',
      }),
    ),
  );
}

/**
 * Feed do Instagram no formato 3:4 (1080×1440), que é o enquadramento atual
 * do feed. Mantém a composição do feed 4:5, com mais respiro vertical.
 */
export function renderInstagramFeed(kit, qrs) {
  return renderFeed(kit, qrs, SOCIAL.instagramFeed);
}

function renderStoryLayout(kit, qrs, variant = 'story') {
  const { width, height, qr } = SOCIAL.story;
  const t = kit.theme;
  const margin = 80;
  const isWhatsApp = variant === 'whatsapp';
  const headerTop = isWhatsApp ? 230 : 260;
  const contentTop = 380;
  const helper = isWhatsApp
    ? 'Acesse agenda.maceio.br e veja o que rola hoje.'
    : 'Toque no link ou escaneie para abrir a agenda.';

  return h(
    'div',
    {
      style: {
        width,
        height,
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: t.bg,
        fontFamily: 'Inter',
      },
    },
    ...background({ kit, width, height }),
    sun({ kit, size: 520, top: 170, right: -260, ring: true }),
    sun({ kit, size: 80, top: 770, right: 92 }),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: headerTop,
          width: width - margin * 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
      },
      brandLockup({ kit, size: 32 }),
      h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            padding: '10px 17px',
            borderRadius: 999,
            backgroundColor: t.chipBg,
            border: `1px solid ${t.chipBorder}`,
            color: t.chipText,
            fontSize: 14,
            fontWeight: 700,
            letterSpacing: 2,
          },
        },
        isWhatsApp ? 'WHATSAPP • MACEIÓ' : 'STORIES • MACEIÓ',
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: contentTop,
          width: width - margin * 2,
          display: 'flex',
          flexDirection: 'column',
        },
      },
      eyebrow({ kit, size: 18 }),
      h('div', { style: { display: 'flex', marginTop: 30 } }, headline({ kit, size: kit.headlineSize + 4 })),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 36,
            width: 780,
            fontSize: 32,
            lineHeight: 1.34,
            fontWeight: 500,
            color: t.muted,
          },
        },
        kit.subhead,
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 42 } },
        categoryRow({ kit, size: 17, limit: 5 }),
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 34 } },
        tagline({ kit, size: 24, width: 780 }),
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 26 } },
        featureRow({ kit, size: 16, width: 920 }),
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          bottom: isWhatsApp ? 300 : 340,
          width: width - margin * 2,
        },
      },
      qrCard({
        kit,
        qr: qrs.social,
        qrSize: qr,
        width: width - margin * 2,
        height: 400,
        helper,
      }),
    ),
  );
}

export function renderStory(kit, qrs) {
  return renderStoryLayout(kit, qrs, 'story');
}

export function renderWhatsAppStatus(kit, qrs) {
  return renderStoryLayout(kit, qrs, 'whatsapp');
}

export function renderX(kit, qrs) {
  const { width, height, qr } = SOCIAL.x;
  const t = kit.theme;
  const margin = 64;
  const headlineSize = Math.round(kit.headlineSize * 0.78);

  return h(
    'div',
    {
      style: {
        width,
        height,
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: t.bg,
        fontFamily: 'Inter',
      },
    },
    ...background({ kit, width, height }),
    sun({ kit, size: 460, top: -70, right: 20, ring: true }),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 58,
          display: 'flex',
          alignItems: 'center',
          gap: 48,
        },
      },
      brandLockup({ kit, size: 30 }),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 220,
          width: 930,
          display: 'flex',
          flexDirection: 'column',
        },
      },
      eyebrow({ kit, size: 17 }),
      h('div', { style: { display: 'flex', marginTop: 26 } }, headline({ kit, size: headlineSize })),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 30,
            width: 760,
            fontSize: 28,
            lineHeight: 1.34,
            fontWeight: 500,
            color: t.muted,
          },
        },
        kit.subhead,
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 34 } },
        categoryRow({ kit, size: 16, limit: 5 }),
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 30 } },
        tagline({ kit, size: 22, width: 760 }),
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          bottom: 58,
          display: 'flex',
          alignItems: 'center',
          gap: 14,
          fontSize: 26,
          fontWeight: 800,
          letterSpacing: -0.5,
          color: t.text,
        },
      },
      'agenda.maceio.br',
      h('div', {
        style: {
          width: 10,
          height: 10,
          borderRadius: '50%',
          backgroundColor: t.accent,
        },
      }),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          right: margin,
          top: 185,
        },
      },
      qrCard({
        kit,
        qr: qrs.social,
        qrSize: qr,
        width: 430,
        height: 560,
        helper: 'Escaneie ou acesse o link do post.',
        layout: 'column',
      }),
    ),
  );
}

export function renderWhatsAppPost(kit, qrs) {
  const { width, height, qr } = SOCIAL.whatsappPost;
  const t = kit.theme;
  const margin = 70;
  const headlineSize = Math.round(kit.headlineSize * 0.77);

  return h(
    'div',
    {
      style: {
        width,
        height,
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: t.bg,
        fontFamily: 'Inter',
      },
    },
    ...background({ kit, width, height }),
    sun({ kit, size: 340, top: 40, right: -110, ring: true }),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 58,
          width: width - margin * 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
      },
      brandLockup({ kit, size: 28 }),
      h('div', {
        style: {
          width: 12,
          height: 12,
          borderRadius: '50%',
          backgroundColor: t.accent,
        },
      }),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 168,
          width: width - margin * 2,
          display: 'flex',
          flexDirection: 'column',
        },
      },
      eyebrow({ kit, size: 15 }),
      h('div', { style: { display: 'flex', marginTop: 24 } }, headline({ kit, size: headlineSize })),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 26,
            width: 760,
            fontSize: 28,
            lineHeight: 1.3,
            fontWeight: 500,
            color: t.muted,
          },
        },
        kit.subhead,
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 30 } },
        categoryRow({ kit, size: 15, limit: 4 }),
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 24 } },
        tagline({ kit, size: 22, width: 760 }),
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          bottom: 64,
          width: width - margin * 2,
        },
      },
      qrCard({
        kit,
        qr: qrs.social,
        qrSize: qr,
        width: width - margin * 2,
        height: 316,
        helper: 'Escaneie e veja a agenda completa.',
      }),
    ),
  );
}

/* --------------------------------------------------------------------------
   Impressos
   -------------------------------------------------------------------------- */

export function renderFlyer(kit, qrs, dims) {
  const { designWidth: width, designHeight: height, qr } = dims;
  const t = kit.theme;
  const margin = 90;
  const headlineSize = kit.printHeadlineSize;

  return h(
    'div',
    {
      style: {
        width,
        height,
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: t.bg,
        fontFamily: 'Inter',
      },
    },
    ...background({ kit, width, height, frame: kit.id.includes('cream') }),
    sun({ kit, size: 400, top: 120, right: -120, ring: true }),
    sun({ kit, size: 72, top: 780, right: 118 }),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 80,
          width: width - margin * 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
      },
      brandLockup({ kit, size: 38 }),
      h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            padding: '11px 20px',
            borderRadius: 999,
            backgroundColor: t.chipBg,
            border: `1px solid ${t.chipBorder}`,
            color: t.chipText,
            fontSize: 15,
            fontWeight: 700,
            letterSpacing: 2,
          },
        },
        'MACEIÓ • AL',
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 270,
          width: width - margin * 2,
          display: 'flex',
          flexDirection: 'column',
        },
      },
      eyebrow({ kit, size: 19 }),
      h(
        'div',
        { style: { display: 'flex', marginTop: 34 } },
        headline({ kit, size: headlineSize, lines: kit.printHeadline, accent: kit.headlineAccent }),
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 36,
            width: 820,
            fontSize: 34,
            lineHeight: 1.32,
            fontWeight: 500,
            color: t.muted,
          },
        },
        kit.printSubhead,
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 44 } },
        categoryRow({ kit, size: 18, limit: 6 }),
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 50 } },
        tagline({ kit, size: 28, width: 900 }),
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 34 } },
        featureRow({ kit, size: 23, width: 1060 }),
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          bottom: margin,
          width: width - margin * 2,
        },
      },
      qrCard({
        kit,
        qr: qrs.flyer,
        qrSize: qr,
        width: width - margin * 2,
        height: 430,
        helper: 'Aponte a câmera e descubra o que rola em Maceió.',
        scale: 1.08,
      }),
    ),
  );
}

export function renderA6(kit, qrs, dims) {
  const { designWidth: width, designHeight: height, qr } = dims;
  const t = kit.theme;
  const margin = 60;
  const headlineSize = Math.round(kit.printHeadlineSize * 0.38);

  return h(
    'div',
    {
      style: {
        width,
        height,
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: t.bg,
        fontFamily: 'Inter',
      },
    },
    ...background({ kit, width, height, frame: kit.id.includes('cream') }),
    sun({ kit, size: 190, top: 46, right: -52, ring: true }),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 58,
          width: width - margin * 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
      },
      brandLockup({ kit, size: 21 }),
      h('div', {
        style: {
          width: 9,
          height: 9,
          borderRadius: '50%',
          backgroundColor: t.accent,
        },
      }),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 148,
          width: width - margin * 2,
          display: 'flex',
          flexDirection: 'column',
        },
      },
      h(
        'div',
        { style: { display: 'flex' } },
        headline({ kit, size: headlineSize, lines: kit.printHeadline, accent: kit.headlineAccent }),
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 18,
            width: 500,
            fontSize: 18,
            lineHeight: 1.3,
            fontWeight: 500,
            color: t.muted,
          },
        },
        kit.printSubhead,
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 20 } },
        categoryRow({ kit, size: 11, limit: 3 }),
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 22,
            width: 500,
            fontSize: 15,
            lineHeight: 1.4,
            fontWeight: 600,
            color: t.muted,
          },
        },
        'Programação por data, categoria e local.',
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 14 } },
        tagline({ kit, size: 17, width: 500 }),
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          bottom: margin,
          width: width - margin * 2,
        },
      },
      qrCard({
        kit,
        qr: qrs.cartao,
        qrSize: qr,
        width: width - margin * 2,
        height: 292,
        helper: 'Escaneie e veja o que rola hoje.',
        scale: 0.7,
      }),
    ),
  );
}

export function renderPoster(kit, qrs, dims) {
  const { designWidth: width, designHeight: height, qr } = dims;
  const t = kit.theme;
  const margin = 90;
  const headlineSize = Math.round(kit.printHeadlineSize * 1.1);

  return h(
    'div',
    {
      style: {
        width,
        height,
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: t.bg,
        fontFamily: 'Inter',
      },
    },
    ...background({ kit, width, height, frame: kit.id.includes('cream') }),
    sun({ kit, size: 470, top: 90, right: -140, ring: true }),
    sun({ kit, size: 92, top: 300, right: 118 }),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 82,
          width: width - margin * 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
      },
      brandLockup({ kit, size: 43 }),
      h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            padding: '11px 21px',
            borderRadius: 999,
            backgroundColor: t.chipBg,
            border: `1px solid ${t.chipBorder}`,
            color: t.chipText,
            fontSize: 16,
            fontWeight: 700,
            letterSpacing: 2,
          },
        },
        'MACEIÓ • AL',
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          top: 310,
          width: width - margin * 2,
          display: 'flex',
          flexDirection: 'column',
        },
      },
      eyebrow({ kit, size: 21 }),
      h(
        'div',
        { style: { display: 'flex', marginTop: 38 } },
        headline({ kit, size: headlineSize, lines: kit.printHeadline, accent: kit.headlineAccent }),
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 40,
            width: 840,
            fontSize: 37,
            lineHeight: 1.3,
            fontWeight: 500,
            color: t.muted,
          },
        },
        kit.printSubhead,
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 46 } },
        categoryRow({ kit, size: 19, limit: 8 }),
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 40 } },
        tagline({ kit, size: 32, width: 900 }),
      ),
      h(
        'div',
        { style: { display: 'flex', marginTop: 34 } },
        featureRow({ kit, size: 26, width: 1060 }),
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: margin,
          bottom: margin,
          width: width - margin * 2,
        },
      },
      qrCard({
        kit,
        qr: qrs.cartaz,
        qrSize: qr,
        width: width - margin * 2,
        height: 460,
        helper: 'Aponte a câmera e descubra a agenda cultural da cidade.',
        scale: 1.16,
      }),
    ),
  );
}
