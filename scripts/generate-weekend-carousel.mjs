#!/usr/bin/env node

/**
 * Gera o carrossel de Instagram com os destaques do próximo fim de semana.
 *
 * A seleção reutiliza o commit 8e01ad3 (`scripts/lib/highlights.mjs`): todos os
 * eventos do fim de semana em America/Maceio entram como destaque. Para caber no
 * limite de 10 imagens, os slides usam o evento mais antigo de cada categoria;
 * os demais continuam na legenda e na agenda do site.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { buildEvents, eventTime, slugify, todayISO } from './lib/events.mjs';
import {
  markWeekendHighlights,
  selectUpcomingWeekend,
  selectWeekendHighlights,
} from './lib/highlights.mjs';
import {
  CAPTION_LINE_HINT,
  CAPTION_MAX_CHARS,
  CAROUSEL_HEIGHT,
  CAROUSEL_WIDTH,
  INSTAGRAM_MAX_SLIDES,
  allocateSlides,
  buildCaption,
  coverAltText,
  ctaAltText,
  datePart,
  eventAltText,
  locationHandle,
  mergeRepeatedEvents,
  nextWeekendFriday,
  selectPreviewEvents,
  weekendLabel,
} from './lib/carousel-layout.mjs';
import { isOutsideMaceio } from './lib/local-events.mjs';
import {
  buildQrDataUri,
  renderCoverSlide,
  renderCtaSlide,
  renderEventSlide,
} from './lib/carousel-card.mjs';
import { flyerToDataUri, renderCardJpeg } from './lib/share-card.mjs';

const DEFAULT_SITE_URL = 'https://agenda.maceio.br';

function help() {
  console.log(`Uso: npm run carousel:weekend -- [opções]

Opções:
  --date YYYY-MM-DD   Data de referência (padrão: próxima sexta em Maceió)
  --max-slides N      Limite de slides (padrão e máximo: ${INSTAGRAM_MAX_SLIDES})
  --out DIR           Diretório de saída (padrão: out/instagram/<sexta>)
  --preview           Gera só capa, contra capa e 3 eventos em out/preview/<sexta>
  --dry-run           Lista a seleção e a legenda sem gerar imagens
  --help              Mostra esta ajuda`);
}

function parseArgs(argv) {
  const args = {
    date: null,
    maxSlides: INSTAGRAM_MAX_SLIDES,
    out: null,
    dryRun: false,
    preview: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--dry-run') {
      args.dryRun = true;
    } else if (arg === '--preview') {
      args.preview = true;
    } else if (arg === '--date') {
      args.date = argv[index + 1];
      index += 1;
    } else if (arg === '--max-slides') {
      args.maxSlides = Number(argv[index + 1]);
      index += 1;
    } else if (arg === '--out') {
      args.out = argv[index + 1];
      index += 1;
    } else if (arg === '--help' || arg === '-h') {
      help();
      process.exit(0);
    } else {
      throw new Error(`Argumento desconhecido: ${arg}`);
    }
  }

  if (!Number.isInteger(args.maxSlides) || args.maxSlides < 3) {
    throw new Error('--max-slides deve ser um inteiro >= 3');
  }

  if (args.maxSlides > INSTAGRAM_MAX_SLIDES) {
    throw new Error(`--max-slides não pode passar de ${INSTAGRAM_MAX_SLIDES}`);
  }

  return args;
}

function resolveNow(value) {
  const reference = value || nextWeekendFriday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reference)) {
    throw new Error('--date deve estar no formato YYYY-MM-DD');
  }
  // Meio-dia em Maceió evita qualquer ambiguidade de virada de dia no runner.
  return new Date(`${reference}T12:00:00-03:00`);
}

/**
 * Títulos que costumam renderizar mal na legenda: muito curtos, com exclamação
 * ou interrogação no fim, ou escritos inteiros em caixa alta.
 */
function needsTitleReview(title) {
  const clean = String(title || '').trim();
  if (!clean) return true;
  if (clean.length < 12) return true;
  if (/[!?]$/.test(clean)) return true;

  const letters = clean.replace(/[^\p{L}]/gu, '');
  return letters.length >= 8 && letters === letters.toUpperCase();
}

function slideLabel(slide, index) {
  if (slide.type === 'cover') return `${index}. capa`;
  if (slide.type === 'cta') return `${index}. CTA`;
  if (slide.type === 'grid') {
    return `${index}. mosaico (${slide.events.length} eventos)`;
  }
  return `${index}. ${slide.event.title}`;
}

async function loadFlyer(event, root, options) {
  if (!event.thumbnail) return null;

  try {
    return await flyerToDataUri(event.thumbnail, root, options);
  } catch (error) {
    console.warn(`  ⚠️ Flyer indisponível para "${event.title}": ${error.message}`);
    return null;
  }
}

/**
 * Preview enxuto para revisão visual: capa, contra capa e três eventos de
 * categorias diferentes. Não substitui o carrossel completo.
 */
async function generatePreview({ args, root, highlights, label, agendaUrl, siteUrl, firstDate }) {
  const outDir = args.out
    ? path.resolve(root, args.out)
    : path.join(root, 'out', 'preview', firstDate);

  if (outDir === root) {
    throw new Error('--out não pode ser a raiz do projeto.');
  }

  fs.mkdirSync(outDir, { recursive: true });
  for (const entry of fs.readdirSync(outDir)) {
    if (/^\d+-.*\.jpg$/.test(entry) || entry === 'manifest.json' || entry === 'alt-text.txt') {
      fs.rmSync(path.join(outDir, entry), { force: true });
    }
  }

  const previewEvents = selectPreviewEvents(highlights, 3);
  const total = 2 + previewEvents.length;
  let slideIndex = 0;
  const slides = [];

  async function write(element, suffix, meta) {
    const nextIndex = slideIndex + 1;
    const { buffer, quality } = await renderCardJpeg(element, {
      width: CAROUSEL_WIDTH,
      height: CAROUSEL_HEIGHT,
      quality: 88,
      maxBytes: 1200 * 1024,
    });
    const file = `${String(nextIndex).padStart(2, '0')}-${suffix}.jpg`;

    fs.writeFileSync(path.join(outDir, file), buffer);
    slideIndex = nextIndex;
    slides.push({ index: nextIndex, file, bytes: buffer.length, quality, ...meta });
  }

  console.log(`Gerando preview em ${outDir}…`);

  const coverFlyers = [];
  for (const event of highlights.slice(0, 3)) {
    coverFlyers.push(
      await loadFlyer(event, root, { width: 300, height: 380, quality: 86 }),
    );
  }

  await write(
    renderCoverSlide({ events: highlights, flyers: coverFlyers, label }),
    'capa',
    { type: 'cover', alt: coverAltText({ label, count: highlights.length }) },
  );

  const qrDataUri = await buildQrDataUri(agendaUrl);
  await write(
    renderCtaSlide({
      url: agendaUrl,
      qrDataUri,
      count: highlights.length,
      label,
    }),
    'contracapa',
    { type: 'cta', alt: ctaAltText({ count: highlights.length, siteUrl }) },
  );

  for (const [eventIndex, event] of previewEvents.entries()) {
    const flyer = await loadFlyer(event, root, {
      width: CAROUSEL_WIDTH,
      height: CAROUSEL_HEIGHT,
      quality: 86,
    });
    const meta = {
      type: 'event',
      eventId: event.id,
      title: event.title,
      alt: eventAltText(event, { hasFlyer: Boolean(flyer) }),
    };
    const suffix = `evento-${eventIndex + 1}`;

    try {
      await write(
        renderEventSlide(event, flyer, { index: slideIndex + 1, total }),
        suffix,
        meta,
      );
    } catch (error) {
      if (!flyer) throw error;
      console.warn(`  ⚠️ Falha em "${event.title}" com flyer (${error.message}); usando fallback.`);
      meta.alt = eventAltText(event, { hasFlyer: false });
      await write(
        renderEventSlide(event, null, { index: slideIndex + 1, total }),
        suffix,
        meta,
      );
    }
  }

  const altText = slides.map((slide) => `${slide.file}\n${slide.alt}`).join('\n\n');
  fs.writeFileSync(path.join(outDir, 'alt-text.txt'), `${altText}\n`, 'utf8');

  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        preview: true,
        window: {
          start: datePart(highlights[0].date),
          end: datePart(highlights[highlights.length - 1].date),
          label,
        },
        highlights: highlights.length,
        previewEvents: previewEvents.map((event) => ({
          id: event.id,
          title: event.title,
          category: event.category,
          date: event.date,
        })),
        slides,
      },
      null,
      2,
    ),
  );

  console.log(`\n✓ Preview com ${slides.length} imagens em ${path.relative(root, outDir)}`);
  for (const slide of slides) console.log(`  ${slide.file}`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = process.cwd();
  const now = resolveNow(args.date);
  const siteUrl = String(process.env.SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
  const agendaUrl = `${siteUrl}/eventos/fim-de-semana/`;

  const events = markWeekendHighlights(buildEvents(root), now);
  const weekend = selectUpcomingWeekend(events, now);

  if (weekend.length === 0) {
    console.error('✖ Nenhum evento no próximo fim de semana. O carrossel não foi gerado.');
    process.exitCode = 1;
    return;
  }

  // Sem o corte de 8 da home: o carrossel usa todos os destaques do fim de semana.
  const rawHighlights = selectWeekendHighlights(events, now, Number.POSITIVE_INFINITY);

  if (rawHighlights.length === 0) {
    console.error('✖ Nenhum destaque no próximo fim de semana. O carrossel não foi gerado.');
    return;
  }

  // O mesmo evento publicado em vários dias vira um único slide com o intervalo.
  const outsideHighlights = [];
  const localHighlights = [];

  for (const item of rawHighlights) {
    (isOutsideMaceio(item) ? outsideHighlights : localHighlights).push(item);
  }

  if (localHighlights.length === 0) {
    console.error(
      '✖ Todos os eventos do próximo fim de semana são de outra cidade. O carrossel não foi gerado.',
    );
    return;
  }

  const highlights = mergeRepeatedEvents(localHighlights);

  const allocation = allocateSlides(highlights, { maxSlides: args.maxSlides });
  const label = weekendLabel(highlights);
  const caption = buildCaption({
    events: highlights,
    siteUrl,
    maxChars: CAPTION_MAX_CHARS,
  });

  if (args.dryRun) {
    console.log(
      `Destaques: ${highlights.length} único(s) (${rawHighlights.length} no fim de semana, ` +
        `${outsideHighlights.length} fora de Maceió)`,
    );
    console.log(
      `Selecionados: ${allocation.bigEvents.length} (o evento mais antigo de cada categoria)`,
    );
    console.log(
      `Slides: ${allocation.totalSlides} (capa + ${allocation.bigEvents.length} categorias + CTA)`,
    );

    allocation.slides.forEach((slide, index) => {
      console.log(`  ${slideLabel(slide, index + 1)}`);
    });

    if (allocation.notSelected.length > 0) {
      console.log(
        `  ${allocation.notSelected.length} evento(s) fora dos slides (seguem na legenda e no site).`,
      );
    }

    console.log(
      `\nLegenda: ${caption.text.length} caracteres (limite ${CAPTION_MAX_CHARS}); ` +
        `maior linha: ${caption.maxLine} (referência ${CAPTION_LINE_HINT}); ` +
        `${highlights.filter((event) => locationHandle(event)).length}/${highlights.length} com @ do local`,
    );
    if (caption.omitted > 0) {
      console.warn(`  ⚠️ ${caption.omitted} evento(s) não couberam na legenda.`);
    }

    const longLines = new Map(caption.longLines.map((item) => [item.id, item.line]));
    const reviewIds = new Set(longLines.keys());
    for (const event of highlights) {
      if (needsTitleReview(event.title)) reviewIds.add(event.id);
    }

    if (reviewIds.size > 0) {
      console.log('\nTítulos para revisar (src/data/editorial-titles.json):');
      for (const event of highlights) {
        if (!reviewIds.has(event.id)) continue;
        const longLine = longLines.get(event.id);
        const reason = longLine
          ? `linha com ${longLine.length} caracteres`
          : 'título genérico, curto ou em caixa alta';
        console.log(`  - ${event.id}\n    "${event.title}" (${reason})`);
      }
    }

    const withoutTime = highlights.filter((event) => !eventTime(event));
    if (withoutTime.length > 0) {
      console.log('\nEventos sem horário (confira a programação):');
      for (const event of withoutTime) {
        console.log(`  - ${datePart(event.date)} ${event.title} (${event.id})`);
      }
    }

    console.log('\nPerfis de origem (confira se o @ é o local do evento):');
    for (const event of highlights) {
      const handle = locationHandle(event);
      console.log(
        `  - ${datePart(event.date)} ${event.title} → ${handle || 'sem perfil'} ` +
          `(${event.location})`,
      );
    }

    console.log('\n--- LEGENDA ---\n');
    console.log(caption.text);
    return;
  }

  const firstDate = datePart(highlights[0].date);

  if (args.preview) {
    await generatePreview({ args, root, highlights, label, agendaUrl, siteUrl, firstDate });
    return;
  }

  const outDir = args.out
    ? path.resolve(root, args.out)
    : path.join(root, 'out', 'instagram', firstDate);

  if (outDir === root) {
    throw new Error('--out não pode ser a raiz do projeto.');
  }

  // Limpa apenas arquivos gerados por este script; não apaga o diretório.
  fs.mkdirSync(outDir, { recursive: true });
  for (const entry of fs.readdirSync(outDir)) {
    if (
      /^slide-\d+.*\.jpg$/.test(entry) ||
      entry === 'caption.txt' ||
      entry === 'alt-text.txt' ||
      entry === 'manifest.json'
    ) {
      fs.rmSync(path.join(outDir, entry), { force: true });
    }
  }

  let slideIndex = 0;
  const renderedSlides = [];

  async function renderAndWrite(element, suffix, meta) {
    const nextIndex = slideIndex + 1;
    const { buffer, quality } = await renderCardJpeg(element, {
      width: CAROUSEL_WIDTH,
      height: CAROUSEL_HEIGHT,
      quality: 88,
      maxBytes: 1200 * 1024,
    });
    const file = `slide-${String(nextIndex).padStart(2, '0')}-${suffix}.jpg`;

    fs.writeFileSync(path.join(outDir, file), buffer);
    slideIndex = nextIndex;
    renderedSlides.push({
      index: nextIndex,
      file,
      bytes: buffer.length,
      quality,
      ...meta,
    });
  }

  console.log(`Gerando carrossel de ${highlights.length} destaques em ${outDir}…`);

  // 1. Capa com faixa de três flyers.
  const coverFlyers = [];
  for (const event of highlights.slice(0, 3)) {
    coverFlyers.push(
      await loadFlyer(event, root, { width: 300, height: 380, quality: 86 }),
    );
  }

  try {
    await renderAndWrite(
      renderCoverSlide({ events: highlights, flyers: coverFlyers, label }),
      'capa',
      {
        type: 'cover',
        eventIds: highlights.slice(0, 3).map((event) => event.id),
        alt: coverAltText({ label, count: highlights.length }),
      },
    );
  } catch (error) {
    console.warn(`  ⚠️ Falha na capa com flyers (${error.message}); tentando sem flyers.`);
    await renderAndWrite(renderCoverSlide({ events: highlights, flyers: [], label }), 'capa', {
      type: 'cover',
      eventIds: [],
      alt: coverAltText({ label, count: highlights.length }),
    });
  }

  // 2. Slides individuais.
  for (const event of allocation.bigEvents) {
    const flyer = await loadFlyer(event, root, {
      width: CAROUSEL_WIDTH,
      height: CAROUSEL_HEIGHT,
      quality: 86,
    });
    const suffix = `evento-${slugify(event.title).slice(0, 40) || 'destaque'}`;
    const meta = {
      type: 'event',
      eventId: event.id,
      title: event.title,
      date: event.date,
      location: event.location,
      alt: eventAltText(event, { hasFlyer: Boolean(flyer) }),
    };
    const element = (uri) =>
      renderEventSlide(event, uri, { index: slideIndex + 1, total: allocation.totalSlides });

    try {
      await renderAndWrite(element(flyer), suffix, meta);
    } catch (error) {
      if (!flyer) throw error;
      console.warn(`  ⚠️ Falha em "${event.title}" com flyer (${error.message}); usando fallback.`);
      meta.alt = eventAltText(event, { hasFlyer: false });
      await renderAndWrite(element(null), suffix, meta);
    }
  }

  // 3. CTA com QR code.
  const qrDataUri = await buildQrDataUri(agendaUrl);
  await renderAndWrite(
    renderCtaSlide({
      url: agendaUrl,
      qrDataUri,
      count: highlights.length,
      label,
    }),
    'cta',
    { type: 'cta', alt: ctaAltText({ count: highlights.length, siteUrl }) },
  );

  if (renderedSlides.length !== allocation.totalSlides) {
    throw new Error(
      `Foram gerados ${renderedSlides.length} slides, mas a alocação previa ${allocation.totalSlides}.`,
    );
  }

  fs.writeFileSync(path.join(outDir, 'caption.txt'), caption.text, 'utf8');

  const altText = renderedSlides.map((slide) => `${slide.file}\n${slide.alt}`).join('\n\n');
  fs.writeFileSync(path.join(outDir, 'alt-text.txt'), `${altText}\n`, 'utf8');

  const selectedIds = new Set(allocation.bigEvents.map((event) => event.id));

  const manifest = {
    generatedAt: new Date().toISOString(),
    referenceDate: todayISO(now),
    window: {
      start: datePart(highlights[0].date),
      end: datePart(highlights[highlights.length - 1].date),
      label,
    },
    siteUrl,
    agendaUrl,
    sourceEvents: rawHighlights.length,
    highlights: highlights.length,
    mergedRepeated: rawHighlights.length - outsideHighlights.length - highlights.length,
    excludedCities: outsideHighlights.map((event) => ({
      id: event.id,
      title: event.title,
      date: event.date,
      location: event.location,
    })),
    totalSlides: allocation.totalSlides,
    selected: allocation.bigEvents.length,
    notSelected: allocation.notSelected.map((event) => ({
      id: event.id,
      title: event.title,
      date: event.date,
      category: event.category,
    })),
    caption: {
      file: 'caption.txt',
      chars: caption.text.length,
      included: caption.included,
      omitted: caption.omitted,
      variant: caption.variant,
      maxLine: caption.maxLine,
      longLines: caption.longLines,
      handles: highlights.filter((event) => locationHandle(event)).length,
    },
    altText: {
      file: 'alt-text.txt',
      count: renderedSlides.length,
    },
    slides: renderedSlides,
    events: highlights.map((event) => ({
      id: event.id,
      title: event.title,
      date: event.date,
      carouselDates: event.carouselDates,
      time: event.time,
      category: event.category,
      location: event.location,
      locationInstagram: locationHandle(event),
      sourceUsername: event.sourceUsername,
      sourceUrl: event.sourceUrl,
      thumbnail: event.thumbnail,
      selected: selectedIds.has(event.id),
    })),
  };

  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

  console.log(`\n✓ ${allocation.totalSlides} slides em ${path.relative(root, outDir)}`);
  console.log(`  ${highlights.length} destaques no fim de semana`);
  console.log(
    `  ${allocation.bigEvents.length} categorias nos slides ` +
      '(o evento mais antigo de cada)',
  );
  console.log(
    `  ${allocation.notSelected.length} evento(s) fora dos slides (seguem na legenda)`,
  );
  console.log(`  legenda: ${caption.text.length} caracteres (${caption.included} eventos)`);
  console.log(
    `  ${highlights.filter((event) => locationHandle(event)).length}/${highlights.length} ` +
      'eventos com @ do local',
  );
  console.log(`  alt text: ${renderedSlides.length} imagens em alt-text.txt`);

  if (outsideHighlights.length > 0) {
    console.log(`  ${outsideHighlights.length} evento(s) de outra cidade foram ignorados.`);
  }

  if (caption.omitted > 0) {
    console.warn(`  ⚠️ ${caption.omitted} evento(s) fora da legenda.`);
  }

  if (caption.text.length > CAPTION_MAX_CHARS) {
    throw new Error(`Legenda com ${caption.text.length} caracteres passa do limite.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

export { main };
