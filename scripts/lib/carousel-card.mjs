/**
 * Layouts 1080x1350 (4:5) do carrossel de Instagram do fim de semana.
 *
 * Reaproveita a marca (`wordmark`), as cores por categoria e o pipeline de
 * renderização (satori + resvg + sharp) dos cards de compartilhamento.
 */

import React from 'react';
import QRCode from 'qrcode';

import {
  COLORS,
  categoryTheme,
} from './share-theme.mjs';
import { wordmark } from './share-card.mjs';
import {
  clampText,
  eventTime,
  formatCardDate,
  priceLabel,
} from './events.mjs';
import {
  CAROUSEL_HEIGHT,
  CAROUSEL_WIDTH,
  formatDateRange,
  formatTimeShort,
  isGenericLocation,
} from './carousel-layout.mjs';
import { WEEKEND_COPY } from './carousel-copy.mjs';

const h = React.createElement;

const WEEKDAY_SHORT = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });

function svgDataUri(svg) {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

function text(content, style = {}) {
  return h('div', { style: { display: 'flex', ...style } }, content);
}

function rootStyle(backgroundColor) {
  return {
    width: CAROUSEL_WIDTH,
    height: CAROUSEL_HEIGHT,
    display: 'flex',
    position: 'relative',
    overflow: 'hidden',
    backgroundColor,
    color: COLORS.ink,
    fontFamily: 'Inter',
  };
}

function brandPill() {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        padding: '12px 18px',
        borderRadius: 999,
        backgroundColor: 'rgba(255,255,255,0.94)',
      },
    },
    wordmark({ size: 24, variant: 'horizontal' }),
  );
}

function counterPill(index, total) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        padding: '10px 16px',
        borderRadius: 999,
        backgroundColor: 'rgba(15,23,42,0.62)',
        color: COLORS.white,
        fontSize: 20,
        fontWeight: 800,
        letterSpacing: 1,
      },
    },
    `${String(index).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
  );
}

function categoryPill(theme) {
  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 8,
        padding: '9px 15px',
        borderRadius: 999,
        backgroundColor: theme.bg,
        border: `1.5px solid ${theme.solid}`,
        color: theme.text,
        fontSize: 15,
        fontWeight: 900,
        letterSpacing: 1.2,
        textTransform: 'uppercase',
      },
    },
    h('div', {
      style: {
        width: 8,
        height: 8,
        borderRadius: '50%',
        backgroundColor: theme.solid,
      },
    }),
    theme.label,
  );
}

function flyerTile(event, flyerDataUri, { width, height, radius = 22 } = {}) {
  const theme = categoryTheme(event.category);
  const dates = event.carouselDates ?? [String(event.date).slice(0, 10)];
  const time = formatTimeShort(eventTime(event));
  const weekday = WEEKDAY_SHORT.format(new Date(`${String(event.date).slice(0, 10)}T12:00:00`))
    .replace('.', '')
    .toUpperCase();
  // A fonte não tem emoji, e o que vem depois dele não é o nome do local.
  const location = String(event.location || '').split(/\p{Extended_Pictographic}/u)[0].trim();
  // Grade de 2 colunas: cartão largo, texto maior.
  const large = width >= 400;
  const stamp =
    dates.length > 1
      ? [formatDateRange(dates), time].filter(Boolean).join(' · ')
      : [weekday, time].filter(Boolean).join(' · ');

  return h(
    'div',
    {
      style: {
        position: 'relative',
        display: 'flex',
        width,
        height,
        borderRadius: radius,
        overflow: 'hidden',
        backgroundColor: theme.bg,
        flexShrink: 0,
      },
    },
    flyerDataUri
      ? h('img', {
          src: flyerDataUri,
          width,
          height,
          style: { position: 'absolute', left: 0, top: 0, width, height, objectFit: 'cover' },
        })
      : h(
          'div',
          {
            style: {
              position: 'absolute',
              left: 0,
              top: 0,
              width,
              height,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.bg,
            },
          },
          text(theme.label, {
            fontSize: Math.round(width * 0.1),
            fontWeight: 900,
            color: theme.text,
            opacity: 0.45,
            textTransform: 'uppercase',
            letterSpacing: 2,
          }),
        ),
    h('div', {
      style: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: Math.round(height * 0.62),
        backgroundImage: 'linear-gradient(180deg, rgba(15,23,42,0) 0%, rgba(15,23,42,0.8) 38%, rgba(15,23,42,0.96) 100%)',
      },
    }),
    h('div', {
      style: {
        position: 'absolute',
        left: 0,
        top: 0,
        width,
        height: 7,
        backgroundColor: theme.solid,
      },
    }),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 14,
          right: 14,
          bottom: 14,
          display: 'flex',
          flexDirection: 'column',
        },
      },
      text(stamp, {
        fontSize: large ? 26 : 20,
        fontWeight: 900,
        color: COLORS.amberLight,
        letterSpacing: 1,
        textTransform: 'uppercase',
      }),
      text(clampText(event.title, 48), {
        marginTop: 5,
        fontSize: large ? 34 : 26,
        lineHeight: 1.12,
        fontWeight: 800,
        color: COLORS.white,
        letterSpacing: -0.3,
      }),
      isGenericLocation(location)
        ? null
        : text(clampText(location, large ? 30 : 24), {
            marginTop: 6,
            fontSize: large ? 24 : 19,
            fontWeight: 700,
            color: COLORS.white,
            opacity: 0.85,
          }),
    ),
  );
}

/**
 * Fundo claro compartilhado pela capa e pela contra capa: os mesmos círculos
 * coral/âmbar do card de QR, para as duas pontas do carrossel parecerem a
 * mesma peça.
 */
function lightDecor() {
  return [
    h('div', {
      key: 'light-coral',
      style: {
        position: 'absolute',
        right: -150,
        top: -160,
        width: 560,
        height: 560,
        borderRadius: '50%',
        backgroundColor: 'rgba(225,29,72,0.12)',
      },
    }),
    h('div', {
      key: 'light-amber',
      style: {
        position: 'absolute',
        left: -180,
        bottom: -220,
        width: 620,
        height: 620,
        borderRadius: '50%',
        backgroundColor: 'rgba(245,158,11,0.14)',
      },
    }),
  ];
}

/** Cartão de flyer da faixa inferior da capa. */
function coverFlyerCard(event, flyerDataUri) {
  const theme = categoryTheme(event.category);

  return h(
    'div',
    {
      style: {
        display: 'flex',
        width: 300,
        height: 380,
        padding: 8,
        borderRadius: 26,
        backgroundColor: COLORS.white,
        boxShadow: '0 18px 44px rgba(15,23,42,0.18)',
        flexShrink: 0,
      },
    },
    h(
      'div',
      {
        style: {
          position: 'relative',
          display: 'flex',
          width: 284,
          height: 364,
          borderRadius: 18,
          overflow: 'hidden',
          backgroundColor: theme.bg,
        },
      },
      flyerDataUri
        ? h('img', {
            src: flyerDataUri,
            width: 284,
            height: 364,
            style: { width: 284, height: 364, objectFit: 'cover' },
          })
        : text(theme.label, {
            fontSize: 26,
            fontWeight: 900,
            color: theme.text,
            textTransform: 'uppercase',
            letterSpacing: 1.5,
            opacity: 0.5,
          }),
    ),
  );
}

/**
 * Capa: mesma paleta clara da contra capa, com faixa de três flyers.
 */
export function renderCoverSlide({ events, flyers = [], label, copy = WEEKEND_COPY }) {
  const [titleFirst, titleSecond] = copy.cover.title;
  const cards = events.slice(0, 3).map((event, index) =>
    h(
      'div',
      {
        key: `cover-card-${event.id || index}`,
        style: { display: 'flex', marginRight: index < 2 ? 24 : 0 },
      },
      coverFlyerCard(event, flyers[index]),
    ),
  );

  return h(
    'div',
    { style: rootStyle(COLORS.rose50) },
    ...lightDecor(),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 56,
          right: 56,
          top: 60,
          bottom: 60,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          zIndex: 3,
        },
      },
      h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          },
        },
        wordmark({ size: 54, variant: 'horizontal' }),
        h(
          'div',
          {
            style: {
              display: 'flex',
              padding: '12px 20px',
              borderRadius: 999,
              border: `2px solid ${COLORS.coral}`,
              backgroundColor: 'rgba(255,255,255,0.72)',
              color: COLORS.coral,
              fontSize: 16,
              fontWeight: 900,
              letterSpacing: 2.2,
              textTransform: 'uppercase',
            },
          },
          copy.cover.pill,
        ),
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
          },
        },
        text('AGENDA CULTURAL DE MACEIÓ', {
          fontSize: 22,
          fontWeight: 900,
          letterSpacing: 5,
          color: COLORS.coral,
        }),
        text(titleFirst, {
          marginTop: 16,
          fontSize: 96,
          lineHeight: 0.94,
          fontWeight: 900,
          letterSpacing: -5,
          color: COLORS.ink,
        }),
        text(titleSecond, {
          fontSize: 96,
          lineHeight: 0.94,
          fontWeight: 900,
          letterSpacing: -5,
          color: COLORS.coral,
        }),
        text(label, {
          marginTop: 22,
          fontSize: 40,
          fontWeight: 800,
          color: COLORS.slate600,
        }),
        h(
          'div',
          {
            style: {
              display: 'flex',
              alignSelf: 'flex-start',
              marginTop: 14,
              padding: '10px 18px',
              borderRadius: 999,
              backgroundColor: COLORS.white,
              border: `1.5px solid ${COLORS.coral}`,
              color: COLORS.coralDark,
              fontSize: 24,
              fontWeight: 800,
            },
          },
          copy.cover.badge(events.length),
        ),
        text('arraste para o lado', {
          marginTop: 22,
          fontSize: 24,
          fontWeight: 900,
          letterSpacing: 1,
          color: COLORS.coral,
        }),
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            justifyContent: 'center',
          },
        },
        ...cards,
      ),
    ),
  );
}


/**
 * Fallback tipográfico para evento sem flyer: mesma paleta clara da capa,
 * sem cobrir mídia (não há mídia).
 */
function renderFallbackEventSlide(event, { index, total }) {
  const date = formatCardDate(event.date);
  const time = formatTimeShort(eventTime(event));
  const dates = event.carouselDates ?? [String(event.date).slice(0, 10)];
  const theme = categoryTheme(event.category);
  const stamp =
    dates.length > 1
      ? [formatDateRange(dates), time].filter(Boolean).join(' · ')
      : [date.weekday, date.day, date.month, time].filter(Boolean).join(' · ');
  const title = clampText(event.title, 96);

  return h(
    'div',
    { style: rootStyle(COLORS.rose50) },
    ...lightDecor(),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 72,
          right: 72,
          top: 64,
          bottom: 64,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          zIndex: 3,
        },
      },
      h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          },
        },
        wordmark({ size: 46, variant: 'horizontal' }),
        counterPill(index, total),
      ),
      h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
          },
        },
        categoryPill(theme),
        text(title, {
          marginTop: 24,
          fontSize: title.length > 70 ? 54 : 64,
          lineHeight: 1.04,
          fontWeight: 900,
          letterSpacing: -2,
          color: COLORS.ink,
        }),
        text(stamp, {
          marginTop: 20,
          fontSize: 26,
          fontWeight: 800,
          color: theme.solid,
          letterSpacing: 1,
          textTransform: 'uppercase',
        }),
        text(clampText(event.location, 80), {
          marginTop: 12,
          fontSize: 24,
          fontWeight: 700,
          color: COLORS.slate600,
        }),
        event.address
          ? text(clampText(event.address, 90), {
              marginTop: 6,
              fontSize: 20,
              fontWeight: 600,
              color: COLORS.slate500,
            })
          : null,
        h(
          'div',
          {
            style: {
              display: 'flex',
              alignSelf: 'flex-start',
              marginTop: 20,
              padding: '8px 14px',
              borderRadius: 999,
              backgroundColor: theme.bg,
              color: theme.text,
              fontSize: 18,
              fontWeight: 800,
            },
          },
          clampText(priceLabel(event), 42),
        ),
      ),
      text('agenda.maceio.br', {
        fontSize: 20,
        fontWeight: 900,
        color: COLORS.coralDark,
      }),
    ),
  );
}

/**
 * Slide individual de um destaque: flyer full-bleed, sem painel de legenda.
 * Só a marca e o contador ficam sobre a mídia.
 */
export function renderEventSlide(event, flyerDataUri, { index, total }) {
  if (!flyerDataUri) return renderFallbackEventSlide(event, { index, total });

  return h(
    'div',
    { style: rootStyle(COLORS.ink) },
    h('img', {
      src: flyerDataUri,
      width: CAROUSEL_WIDTH,
      height: CAROUSEL_HEIGHT,
      style: {
        position: 'absolute',
        left: 0,
        top: 0,
        width: CAROUSEL_WIDTH,
        height: CAROUSEL_HEIGHT,
        objectFit: 'cover',
      },
    }),
    h('div', {
      style: {
        position: 'absolute',
        left: 0,
        top: 0,
        width: CAROUSEL_WIDTH,
        height: 260,
        backgroundImage: 'linear-gradient(180deg, rgba(15,23,42,0.55) 0%, rgba(15,23,42,0) 100%)',
      },
    }),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 32,
          top: 32,
          right: 32,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 3,
        },
      },
      brandPill(),
      counterPill(index, total),
    ),
  );
}

/**
 * Mosaico "E tem mais" com os destaques que não couberam nos slides grandes.
 */
export function renderGridSlide({ events, flyers = [], index, total, copy = WEEKEND_COPY }) {
  const gap = 14;
  const columns = events.length <= 2 ? events.length : events.length <= 4 ? 2 : 3;
  const rows = Math.max(1, Math.ceil(events.length / columns));
  const tileWidth = Math.floor((984 - gap * (columns - 1)) / columns);
  const tileHeight = Math.min(620, Math.floor((1048 - gap * (rows - 1)) / rows));
  const usedHeight = rows * tileHeight + gap * (rows - 1);
  const gridOffset = Math.max(0, Math.floor((1048 - usedHeight) / 2));

  return h(
    'div',
    { style: rootStyle(COLORS.paper) },
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 48,
          top: 56,
          right: 48,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
        },
      },
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column' } },
        text(copy.grid.kicker, {
          fontSize: 21,
          fontWeight: 900,
          letterSpacing: 4.5,
          color: COLORS.coral,
        }),
        text(copy.grid.title, {
          marginTop: 8,
          fontSize: 60,
          lineHeight: 1,
          fontWeight: 900,
          letterSpacing: -2.2,
          color: COLORS.ink,
        }),
        text(`${events.length} ${events.length === 1 ? 'evento' : 'eventos'}`, {
          marginTop: 10,
          fontSize: 22,
          fontWeight: 600,
          color: COLORS.slate500,
        }),
      ),
      counterPill(index, total),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 48,
          top: 240 + gridOffset,
          width: 984,
          height: 1048,
          display: 'flex',
          flexWrap: 'wrap',
          gap,
        },
      },
      ...events.map((event, eventIndex) =>
        h(
          'div',
          { key: `grid-${event.id || eventIndex}`, style: { display: 'flex' } },
          flyerTile(event, flyers[eventIndex], {
            width: tileWidth,
            height: tileHeight,
            radius: 20,
          }),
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
          bottom: 30,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          fontSize: 18,
          fontWeight: 700,
          color: COLORS.slate500,
        },
      },
      text('Curadoria Agenda Maceió'),
      text('agenda.maceio.br', { color: COLORS.coralDark, fontWeight: 900 }),
    ),
  );
}

/** QR code em SVG data URI para o card final. */
export async function buildQrDataUri(url) {
  const svg = await QRCode.toString(url, {
    type: 'svg',
    errorCorrectionLevel: 'H',
    margin: 2,
    width: 720,
    color: { dark: COLORS.ink, light: COLORS.white },
  });

  return svgDataUri(svg);
}

/** Slide final com QR code e chamada para a agenda completa. */
export function renderCtaSlide({ url, qrDataUri, count, label, copy = WEEKEND_COPY }) {
  const [titleFirst, titleSecond] = copy.cta.title;

  return h(
    'div',
    { style: rootStyle(COLORS.rose50) },
    h('div', {
      style: {
        position: 'absolute',
        right: -150,
        top: -160,
        width: 560,
        height: 560,
        borderRadius: '50%',
        backgroundColor: 'rgba(225,29,72,0.12)',
      },
    }),
    h('div', {
      style: {
        position: 'absolute',
        left: -180,
        bottom: -220,
        width: 620,
        height: 620,
        borderRadius: '50%',
        backgroundColor: 'rgba(245,158,11,0.14)',
      },
    }),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 72,
          right: 72,
          top: 64,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        },
      },
      wordmark({ size: 54, variant: 'horizontal' }),
      text(`${count} ${count === 1 ? 'evento' : 'eventos'}`, {
        fontSize: 20,
        fontWeight: 800,
        color: COLORS.slate500,
      }),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 72,
          right: 72,
          top: 190,
          bottom: 90,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
        },
      },
      text(copy.cta.kicker, {
        fontSize: 22,
        fontWeight: 900,
        letterSpacing: 5,
        color: COLORS.coral,
      }),
      text(titleFirst, {
        marginTop: 18,
        fontSize: 80,
        lineHeight: 0.98,
        fontWeight: 900,
        letterSpacing: -3.5,
        color: COLORS.ink,
      }),
      text(titleSecond, {
        fontSize: 80,
        lineHeight: 0.98,
        fontWeight: 900,
        letterSpacing: -3.5,
        color: COLORS.coral,
      }),
      text(label, {
        marginTop: 20,
        fontSize: 28,
        fontWeight: 600,
        color: COLORS.slate600,
      }),
      h(
        'div',
        {
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 34,
            width: 380,
            height: 380,
            padding: 30,
            borderRadius: 34,
            backgroundColor: COLORS.white,
            boxShadow: '0 26px 70px rgba(15,23,42,0.16)',
          },
        },
        h('img', {
          src: qrDataUri,
          width: 320,
          height: 320,
          style: { width: 320, height: 320 },
        }),
      ),
      text(url.replace(/^https?:\/\//, ''), {
        marginTop: 26,
        fontSize: 26,
        fontWeight: 900,
        color: COLORS.coralDark,
        textAlign: 'center',
      }),
      text('Aponte a câmera e salve este post.', {
        marginTop: 10,
        fontSize: 24,
        fontWeight: 600,
        color: COLORS.slate500,
      }),
    ),
    h(
      'div',
      {
        style: {
          position: 'absolute',
          left: 72,
          right: 72,
          bottom: 40,
          display: 'flex',
          justifyContent: 'center',
          fontSize: 18,
          fontWeight: 600,
          color: COLORS.slate500,
        },
      },
      'Curadoria Agenda Maceió · atualizado diariamente',
    ),
  );
}
