import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import React from 'react';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';

import {
  COLORS,
  FONT_FILES,
  HOME_SHARE_HEIGHT,
  HOME_SHARE_WIDTH,
  SHARE_HEIGHT,
  SHARE_JPEG_QUALITY,
  SHARE_MAX_BYTES,
  SHARE_WIDTH,
  categoryTheme,
} from './share-theme.mjs';
import {
  clampText,
  eventTime,
  formatCardDate,
  priceLabel,
} from './events.mjs';

const h = React.createElement;
const require = createRequire(import.meta.url);

let fontsCache;

function loadFonts() {
  if (fontsCache) return fontsCache;

  fontsCache = Object.entries(FONT_FILES).map(([weight, file]) => ({
    name: 'Inter',
    data: fs.readFileSync(require.resolve(`@fontsource/inter/files/${file}`)),
    weight: Number(weight),
    style: 'normal',
  }));

  return fontsCache;
}

function svgDataUri(svg) {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

function waveSvg(color, height = 120) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_WIDTH}" height="${height}" viewBox="0 0 ${SHARE_WIDTH} ${height}" preserveAspectRatio="none"><path d="M0 62 Q 75 4 150 62 T 300 62 T 450 62 T 600 62 T 750 62 T 900 62 T 1050 62 T 1200 62 V${height} H0 Z" fill="${color}"/></svg>`;
}

function underlineSvg(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="8" viewBox="0 0 120 8" preserveAspectRatio="none"><path d="M1 5q7-6 14 0t14 0t14 0t14 0t14 0t14 0t14 0t14 0" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/></svg>`;
}

function brandMarkSvg(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${color}"/><circle cx="45" cy="19" r="6" fill="${COLORS.amber}"/><path d="M14 32q6.5-7 13 0t13 0t10 0" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M14 43q6.5-7 13 0t13 0t10 0" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".55"/></svg>`;
}

function iconSvg(name, color) {
  const paths = {
    pin: '<path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11z"/><circle cx="12" cy="10" r="2.4"/>',
    calendar:
      '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    ticket:
      '<path d="M3 9V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2.5 2.5 0 0 0 0 5v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2.5 2.5 0 0 0 0-5z"/><path d="M13 4v16" stroke-dasharray="2 3"/>',
  };

  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.calendar}</svg>`;
}

function icon(name, color, size = 18) {
  return h('img', {
    src: svgDataUri(iconSvg(name, color)),
    width: size,
    height: size,
    style: { width: size, height: size, marginTop: 2, flexShrink: 0 },
  });
}

function infoRow(iconName, content, options = {}) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        marginTop: options.marginTop ?? 9,
      },
    },
    icon(iconName, options.color || COLORS.coral, options.size || 17),
    h(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          fontSize: options.fontSize || 15,
          lineHeight: 1.35,
          color: options.textColor || COLORS.slate600,
          minWidth: 0,
        },
      },
      content,
    ),
  );
}

/**
 * Assinatura “agenda Maceió” em HTML/flex para o satori.
 * A onda e o sol são imagens SVG embutidas para manter o mesmo desenho da UI.
 */
export function wordmark({ size = 40, variant = 'stacked', tone = 'default' } = {}) {
  const inverse = tone === 'inverse';
  const agendaColor = inverse ? COLORS.white : COLORS.ink;
  const maceioColor = inverse ? COLORS.coralLight : COLORS.coral;
  const dotColor = inverse ? COLORS.amberLight : COLORS.amber;
  const waveColor = inverse ? COLORS.coralLight : COLORS.coral;
  const letterSpacing = -Math.round(size * 0.05);
  const dotSize = Math.round(size * 0.16);

  const agenda = h(
    'div',
    {
      style: {
        display: 'flex',
        position: 'relative',
        paddingRight: dotSize + 4,
        color: agendaColor,
        fontSize: size,
        fontWeight: 800,
        lineHeight: 0.86,
        letterSpacing,
      },
    },
    'agenda',
    h('div', {
      style: {
        position: 'absolute',
        right: 0,
        top: Math.round(size * 0.02),
        width: dotSize,
        height: dotSize,
        borderRadius: '50%',
        backgroundColor: dotColor,
      },
    }),
  );

  const maceio = h(
    'div',
    {
      style: {
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        color: maceioColor,
        fontSize: size,
        fontWeight: 800,
        lineHeight: 0.86,
        letterSpacing,
      },
    },
    'Maceió',
    h('img', {
      src: svgDataUri(underlineSvg(waveColor)),
      width: Math.round(size * 3.1),
      height: Math.max(4, Math.round(size * 0.14)),
      style: {
        position: 'absolute',
        left: 0,
        bottom: -Math.max(5, Math.round(size * 0.14)),
        width: Math.round(size * 3.1),
        height: Math.max(4, Math.round(size * 0.14)),
      },
    }),
  );

  return h(
    'div',
    {
      style: {
        display: 'flex',
        flexDirection: variant === 'horizontal' ? 'row' : 'column',
        alignItems: variant === 'horizontal' ? 'baseline' : 'flex-start',
        gap: variant === 'horizontal' ? Math.round(size * 0.16) : Math.round(size * 0.12),
      },
    },
    agenda,
    maceio,
  );
}

function categoryChip(theme, { size = 12 } = {}) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignSelf: 'flex-start',
        alignItems: 'center',
        gap: 7,
        padding: '9px 14px',
        borderRadius: 999,
        backgroundColor: theme.bg,
        border: `1px solid ${theme.solid}`,
        color: theme.text,
        fontSize: size,
        fontWeight: 800,
        letterSpacing: 1,
        textTransform: 'uppercase',
      },
    },
    h('div', {
      style: {
        width: 7,
        height: 7,
        borderRadius: '50%',
        backgroundColor: theme.solid,
      },
    }),
    theme.label,
  );
}

function backgroundDecorations() {
  return [
    h('div', {
      key: 'bg-glow',
      style: {
        position: 'absolute',
        right: -100,
        top: -160,
        width: 560,
        height: 560,
        borderRadius: '50%',
        backgroundColor: 'rgba(253,164,175,0.38)',
      },
    }),
    h('div', {
      key: 'bg-glow-2',
      style: {
        position: 'absolute',
        left: -120,
        bottom: -230,
        width: 480,
        height: 480,
        borderRadius: '50%',
        backgroundColor: 'rgba(245,158,11,0.10)',
      },
    }),
  ];
}

export function renderHomeCard({ eventCount = 0 } = {}) {
  const note =
    eventCount > 0 ? `${eventCount} eventos esta semana` : 'Atualizado diariamente';

  return h(
    'div',
    {
      style: {
        width: HOME_SHARE_WIDTH,
        height: HOME_SHARE_HEIGHT,
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: COLORS.rose50,
        color: COLORS.ink,
        fontFamily: 'Inter',
      },
    },
    // Sol: fica atrás do card, aparecendo no canto superior direito.
    h('div', {
      style: {
        position: 'absolute',
        right: 60,
        top: 90,
        width: 300,
        height: 300,
        borderRadius: '50%',
        backgroundColor: 'rgba(245,158,11,0.13)',
      },
    }),
    h('div', {
      style: {
        position: 'absolute',
        right: 100,
        top: 130,
        width: 220,
        height: 220,
        borderRadius: '50%',
        backgroundImage: `linear-gradient(135deg, ${COLORS.amberLight}, ${COLORS.amber})`,
      },
    }),
    // Ondas de fundo, visíveis abaixo do card.
    h('img', {
      src: svgDataUri(waveSvg(COLORS.coral, 320)),
      width: HOME_SHARE_WIDTH,
      height: 320,
      style: {
        position: 'absolute',
        left: 0,
        bottom: 0,
        width: HOME_SHARE_WIDTH,
        height: 320,
        opacity: 0.1,
      },
    }),
    h('img', {
      src: svgDataUri(waveSvg(COLORS.coral, 220)),
      width: HOME_SHARE_WIDTH,
      height: 220,
      style: {
        position: 'absolute',
        left: 0,
        bottom: 0,
        width: HOME_SHARE_WIDTH,
        height: 220,
        opacity: 0.07,
      },
    }),
    // Card branco central: a área que sobrevive ao thumbnail 1:1 do WhatsApp.
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 120,
          top: 180,
          width: 960,
          height: 860,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '56px 64px',
          backgroundColor: COLORS.white,
          border: `1px solid ${COLORS.rose100}`,
          borderRadius: 44,
          boxShadow: '0 34px 80px rgba(136,19,55,0.16)',
          overflow: 'hidden',
          zIndex: 2,
        },
      },
      h('div', {
        style: {
          position: 'absolute',
          left: 0,
          top: 0,
          right: 0,
          height: 8,
          backgroundColor: COLORS.coral,
        },
      }),
      wordmark({ size: 128, variant: 'stacked' }),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 40,
            fontSize: 15,
            fontWeight: 800,
            letterSpacing: 3.5,
            color: COLORS.coral,
            textAlign: 'center',
            textTransform: 'uppercase',
          },
        },
        'A agenda cultural de Maceió',
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 24,
            width: '100%',
            maxWidth: 760,
            fontSize: 30,
            lineHeight: 1.35,
            color: COLORS.slate600,
            fontWeight: 400,
            textAlign: 'center',
          },
        },
        'Descubra o que a cidade tem de melhor: shows, teatro, festivais, exposições e barzinhos.',
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 12,
            marginTop: 34,
            width: '100%',
            maxWidth: 800,
          },
        },
        ...['Shows', 'Teatro', 'Festivais', 'Stand-up', 'Exposições'].map((label) =>
          h(
            'div',
            {
              key: label,
              style: {
                display: 'flex',
                padding: '11px 18px',
                borderRadius: 999,
                backgroundColor: COLORS.rose50,
                border: `1px solid ${COLORS.rose200}`,
                color: COLORS.coralDark,
                fontSize: 15,
                fontWeight: 800,
              },
            },
            label,
          ),
        ),
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 34,
            fontSize: 17,
            fontWeight: 800,
            color: COLORS.coralDark,
          },
        },
        'agenda.maceio.br',
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            marginTop: 12,
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: 1,
            color: COLORS.slate500,
            textTransform: 'uppercase',
          },
        },
        note,
      ),
    ),
  );
}

export function renderEventCard(event, flyerDataUri) {
  const date = formatCardDate(event.date);
  const time = eventTime(event);
  const theme = categoryTheme(event.category);
  const title = clampText(event.title, 62);
  const titleSize = title.length > 48 ? 33 : 37;
  const price = clampText(priceLabel(event), 46);
  const thumbnail = flyerDataUri
    ? h('img', {
        src: flyerDataUri,
        width: 330,
        height: 432,
        style: { width: 330, height: 432, objectFit: 'cover', flexShrink: 0 },
      })
    : h(
        'div',
        {
          style: {
            display: 'flex',
            width: 330,
            height: 432,
            flexShrink: 0,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.bg,
          },
        },
        h('img', {
          src: svgDataUri(brandMarkSvg(theme.solid)),
          width: 96,
          height: 96,
          style: { width: 96, height: 96 },
        }),
      );

  return h(
    'div',
    {
      style: {
        width: SHARE_WIDTH,
        height: SHARE_HEIGHT,
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: COLORS.paper,
        color: COLORS.ink,
        fontFamily: 'Inter',
      },
    },
    ...backgroundDecorations(),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 48,
          top: 34,
          right: 48,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          zIndex: 3,
        },
      },
      wordmark({ size: 30, variant: 'horizontal' }),
      categoryChip(theme),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 80,
          top: 116,
          width: 1040,
          height: 432,
          display: 'flex',
          backgroundColor: COLORS.white,
          borderRadius: 28,
          overflow: 'hidden',
          boxShadow: '0 30px 70px rgba(15,23,42,0.18)',
          zIndex: 2,
        },
      },
      h('div', {
        style: {
          position: 'absolute',
          left: 0,
          top: 0,
          right: 0,
          height: 6,
          backgroundColor: theme.solid,
          zIndex: 3,
        },
      }),
      thumbnail,
      h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minWidth: 0,
            padding: '32px 40px',
          },
        },
        h(
          'div',
          {
            style: {
              display: 'flex',
              alignItems: 'center',
              gap: 18,
            },
          },
          h(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                width: 112,
                flexShrink: 0,
              },
            },
            h(
              'div',
              {
                style: {
                  display: 'flex',
                  fontSize: 76,
                  fontWeight: 900,
                  lineHeight: 0.86,
                  letterSpacing: -4,
                  color: COLORS.coral,
                },
              },
              date.day,
            ),
            h(
              'div',
              {
                style: {
                  display: 'flex',
                  fontSize: 17,
                  fontWeight: 900,
                  letterSpacing: 2,
                  color: COLORS.coralDark,
                  textTransform: 'uppercase',
                },
              },
              date.month,
            ),
            h(
              'div',
              {
                style: {
                  display: 'flex',
                  fontSize: 13,
                  fontWeight: 600,
                  color: COLORS.slate500,
                  marginTop: 2,
                },
              },
              date.weekday,
            ),
          ),
          h(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                minWidth: 0,
              },
            },
            h(
              'div',
              {
                style: {
                  display: 'flex',
                  fontSize: 11,
                  fontWeight: 800,
                  letterSpacing: 2,
                  color: theme.solid,
                  textTransform: 'uppercase',
                },
              },
              'Curadoria Agenda Maceió',
            ),
            h(
              'div',
              {
                style: {
                  display: 'flex',
                  marginTop: 8,
                  fontSize: titleSize,
                  lineHeight: 1.08,
                  fontWeight: 900,
                  letterSpacing: -1.4,
                  color: COLORS.ink,
                },
              },
              title,
            ),
          ),
        ),
        h(
          'div',
          {
            style: {
              display: 'flex',
              flexDirection: 'column',
              marginTop: 16,
            },
          },
          infoRow('pin', [
            h(
              'div',
              {
                key: 'venue',
                style: {
                  display: 'flex',
                  fontWeight: 700,
                  color: COLORS.ink,
                  fontSize: 16,
                },
              },
              clampText(event.location, 44),
            ),
            event.address
              ? h(
                  'div',
                  {
                    key: 'address',
                    style: {
                      display: 'flex',
                      marginTop: 2,
                      fontSize: 13,
                      color: COLORS.slate500,
                    },
                  },
                  clampText(event.address, 62),
                )
              : null,
          ]),
          infoRow(
            'clock',
            time
              ? `${date.weekday}, ${date.day} de ${date.monthLong} · ${time}`
              : `${date.weekday}, ${date.day} de ${date.monthLong} · horário a confirmar`,
            { marginTop: 8 },
          ),
        ),
        h(
          'div',
          {
            style: {
              display: 'flex',
              alignSelf: 'flex-start',
              marginTop: 16,
              padding: '9px 15px',
              borderRadius: 999,
              backgroundColor: theme.bg,
              color: theme.text,
              fontSize: 14,
              fontWeight: 800,
            },
          },
          price,
        ),
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 48,
          right: 48,
          bottom: 27,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          color: COLORS.slate500,
          fontSize: 14,
          fontWeight: 600,
          zIndex: 3,
        },
      },
      h('div', { style: { display: 'flex' } }, 'Curadoria local · atualizado diariamente'),
      h(
        'div',
        {
          style: {
            display: 'flex',
            fontWeight: 800,
            color: COLORS.coralDark,
          },
        },
        'agenda.maceio.br',
      ),
    ),
  );
}

export function renderFallbackCard(event) {
  const date = formatCardDate(event.date);
  const time = eventTime(event);
  const theme = categoryTheme(event.category);
  const title = clampText(event.title, 68);
  const titleSize = title.length > 48 ? 50 : 58;
  const price = clampText(priceLabel(event), 44);

  return h(
    'div',
    {
      style: {
        width: SHARE_WIDTH,
        height: SHARE_HEIGHT,
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: COLORS.cream,
        color: COLORS.ink,
        fontFamily: 'Inter',
      },
    },
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 52,
          top: 38,
          right: 52,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          zIndex: 2,
        },
      },
      wordmark({ size: 28, variant: 'horizontal' }),
      h(
        'div',
        {
          style: {
            display: 'flex',
            fontSize: 14,
            fontWeight: 800,
            letterSpacing: 1.4,
            color: '#9A3412',
            textTransform: 'uppercase',
          },
        },
        `${date.day} · ${date.month} · ${new Date(event.date).getFullYear()}`,
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 52,
          top: 100,
          right: 52,
          bottom: 58,
          display: 'flex',
          gap: 38,
          zIndex: 2,
        },
      },
      h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minWidth: 0,
          },
        },
        categoryChip(theme, { size: 10 }),
        h(
          'div',
          {
            style: {
              display: 'flex',
              marginTop: 16,
              fontSize: 12,
              fontWeight: 900,
              letterSpacing: 2.4,
              color: theme.solid,
              textTransform: 'uppercase',
            },
          },
          'Agenda cultural · Maceió',
        ),
        h(
          'div',
          {
            style: {
              display: 'flex',
              marginTop: 10,
              fontSize: titleSize,
              lineHeight: 0.98,
              fontWeight: 900,
              letterSpacing: -2.5,
              color: COLORS.ink,
            },
          },
          title,
        ),
        h(
          'div',
          {
            style: {
              display: 'flex',
              flexDirection: 'column',
              marginTop: 18,
            },
          },
          infoRow('pin', clampText(`${event.location}${event.address ? ` · ${event.address}` : ''}`, 72), {
            color: theme.solid,
            fontSize: 17,
          }),
          infoRow(
            'clock',
            time
              ? `${date.weekday}, ${date.day} de ${date.monthLong} · ${time}`
              : `${date.weekday}, ${date.day} de ${date.monthLong}`,
            { color: theme.solid, fontSize: 17, marginTop: 7 },
          ),
          infoRow('ticket', price, { color: theme.solid, fontSize: 17, marginTop: 7 }),
        ),
        h(
          'div',
          {
            style: {
              display: 'flex',
              alignItems: 'baseline',
              marginTop: 'auto',
              paddingTop: 10,
            },
          },
          h(
            'div',
            {
              style: {
                display: 'flex',
                fontSize: 196,
                fontWeight: 900,
                lineHeight: 0.72,
                letterSpacing: -8,
                color: theme.solid,
              },
            },
            date.day,
          ),
          h(
            'div',
            {
              style: {
                display: 'flex',
                marginLeft: 12,
                fontSize: 44,
                fontWeight: 900,
                letterSpacing: -1,
                color: theme.solid,
              },
            },
            date.month,
          ),
        ),
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            width: 350,
            height: 462,
            flexShrink: 0,
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 24,
            borderRadius: 18,
            border: '10px solid #fff',
            backgroundColor: theme.bg,
            boxShadow: '0 24px 50px rgba(15,23,42,0.20)',
            transform: 'rotate(2deg)',
            position: 'relative',
            overflow: 'hidden',
          },
        },
        h('img', {
          src: svgDataUri(waveSvg(theme.solid, 90)),
          width: 350,
          height: 90,
          style: {
            position: 'absolute',
            left: 0,
            bottom: 0,
            width: 350,
            height: 90,
            opacity: 0.18,
          },
        }),
        h(
          'div',
          {
            style: {
              display: 'flex',
              fontSize: 10,
              fontWeight: 900,
              letterSpacing: 2,
              color: theme.text,
              textTransform: 'uppercase',
            },
          },
          'Maceió · AL',
        ),
        h(
          'div',
          {
            style: {
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 18,
            },
          },
          h('img', {
            src: svgDataUri(brandMarkSvg(theme.solid)),
            width: 96,
            height: 96,
            style: { width: 96, height: 96 },
          }),
          wordmark({ size: 26, variant: 'stacked' }),
        ),
        h(
          'div',
          {
            style: {
              display: 'flex',
              fontSize: 10,
              fontWeight: 900,
              letterSpacing: 1.5,
              color: theme.text,
              textTransform: 'uppercase',
            },
          },
          'Cultura local',
        ),
      ),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 52,
          right: 52,
          bottom: 28,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          fontSize: 13,
          fontWeight: 700,
          color: COLORS.slate500,
          zIndex: 3,
        },
      },
      h('div', { style: { display: 'flex' } }, 'Curadoria Agenda Maceió'),
      h(
        'div',
        {
          style: {
            display: 'flex',
            fontWeight: 800,
            color: COLORS.coralDark,
          },
        },
        'agenda.maceio.br',
      ),
    ),
  );
}

function renderPng(element, { width = SHARE_WIDTH, height = SHARE_HEIGHT } = {}) {
  const fonts = loadFonts();

  return satori(element, {
    width,
    height,
    fonts,
  }).then((svg) => {
    const resvg = new Resvg(svg, {
      fitTo: { mode: 'width', value: width },
    });
    return Buffer.from(resvg.render().asPng());
  });
}

/** Renderiza o card em PNG (fallback estático usado em public/og-image.png). */
export async function renderCardPng(element, options = {}) {
  return renderPng(element, options);
}

/**
 * Renderiza o card para JPEG respeitando o orçamento de bytes. Se a foto deixar
 * o arquivo acima do limite, a qualidade cai progressivamente sem regerar o SVG.
 */
export async function renderCardJpeg(element, options = {}) {
  const {
    quality = SHARE_JPEG_QUALITY,
    width = SHARE_WIDTH,
    height = SHARE_HEIGHT,
  } = options;
  const png = await renderPng(element, { width, height });
  let currentQuality = quality;
  let jpeg = await sharp(png).jpeg({ quality: currentQuality }).toBuffer();

  while (jpeg.length > SHARE_MAX_BYTES && currentQuality > 60) {
    currentQuality -= 6;
    jpeg = await sharp(png).jpeg({ quality: currentQuality }).toBuffer();
  }

  return { buffer: jpeg, quality: currentQuality };
}

export function shareHash(value) {
  return createHash('sha1').update(String(value)).digest('hex').slice(0, 10);
}

function resolveThumbnailPath(thumbnail, root) {
  const relative = thumbnail.replace(/^\//, '');
  const candidates = [path.join(root, 'public', relative), path.join(root, relative)];
  return candidates.find((file) => fs.existsSync(file)) || null;
}

/**
 * Converte o flyer para JPEG 2x e devolve um data URI. O satori/resvg lidam
 * melhor com JPEG do que com WebP; o sharp normaliza, corta e reduz o arquivo.
 */
export async function flyerToDataUri(thumbnail, root) {
  if (!thumbnail) return null;

  let input;
  if (/^https?:\/\//i.test(thumbnail)) {
    const response = await fetch(thumbnail, {
      headers: { 'user-agent': 'AgendaMaceioBot/1.0' },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} ao baixar ${thumbnail}`);
    input = Buffer.from(await response.arrayBuffer());
  } else {
    const file = resolveThumbnailPath(thumbnail, root);
    if (!file) throw new Error(`Thumbnail não encontrada: ${thumbnail}`);
    input = fs.readFileSync(file);
  }

  const processed = await sharp(input)
    .rotate()
    .resize(660, 864, { fit: 'cover', position: 'centre' })
    .flatten({ background: COLORS.white })
    .jpeg({ quality: 86 })
    .toBuffer();

  return `data:image/jpeg;base64,${processed.toString('base64')}`;
}
