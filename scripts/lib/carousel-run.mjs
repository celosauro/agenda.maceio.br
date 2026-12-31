/**
 * Fluxo compartilhado do carrossel de Instagram.
 *
 * Os posts do fim de semana (`generate-weekend-carousel.mjs`) e do dia
 * corrente (`generate-today-carousel.mjs`) usam o mesmo layout, a mesma
 * legenda e as mesmas validações. Cada entrada define apenas a seleção dos
 * eventos, o rótulo da janela, a copy e os diretórios de saída.
 *
 * Tudo que é comum — argumentos, `--dry-run`, `--preview`, renderização,
 * `caption.txt`, `alt-text.txt` e `manifest.json` — mora aqui.
 */

import fs from 'node:fs';
import path from 'node:path';

import { buildEvents, eventTime, slugify, todayISO } from './events.mjs';
import { WEEKEND_COPY } from './carousel-copy.mjs';
import {
  CAPTION_LINE_HINT,
  CAPTION_MAX_CHARS,
  CAROUSEL_HEIGHT,
  CAROUSEL_WIDTH,
  INSTAGRAM_MAX_SLIDES,
  agendaUrl,
  allocateSlides,
  buildCaption,
  coverAltText,
  ctaAltText,
  datePart,
  eventAltText,
  gridAltText,
  locationHandle,
  mergeRepeatedEvents,
  selectPreviewEvents,
} from './carousel-layout.mjs';
import { isOutsideMaceio } from './local-events.mjs';
import {
  buildQrDataUri,
  renderCoverSlide,
  renderCtaSlide,
  renderEventSlide,
  renderGridSlide,
} from './carousel-card.mjs';
import { flyerToDataUri, renderCardJpeg } from './share-card.mjs';

const DEFAULT_SITE_URL = 'https://agenda.maceio.br';

function help(config) {
  console.log(`Uso: npm run ${config.scriptName} -- [opções]

Opções:
  --date YYYY-MM-DD   ${config.dateHelp}
  --max-slides N      Limite de slides (padrão e máximo: ${INSTAGRAM_MAX_SLIDES})
  --out DIR           ${config.outHelp}
  --preview           ${config.previewHelp}
  --dry-run           Lista a seleção e a legenda sem gerar imagens
  --allow-empty       Sai com código 0 sem gerar arquivos quando a janela está vazia
                      (usado pelo workflow de publicação para pular o dia sem falhar)
  --help              Mostra esta ajuda`);
}

/**
 * Código de saída quando a janela não tem eventos. Com `--allow-empty` o
 * workflow segue para o passo de checagem do manifest e trata como skip.
 */
export function emptyWindowExitCode(allowEmpty) {
  return allowEmpty ? 0 : 1;
}

export function parseArgs(config, argv) {
  const args = {
    date: null,
    maxSlides: INSTAGRAM_MAX_SLIDES,
    out: null,
    dryRun: false,
    preview: false,
    allowEmpty: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--dry-run') {
      args.dryRun = true;
    } else if (arg === '--preview') {
      args.preview = true;
    } else if (arg === '--allow-empty') {
      args.allowEmpty = true;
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
      help(config);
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

function resolveNow(value, config) {
  const reference = value || config.defaultDate(new Date());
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

function allocationSummary({ bigEvents, gridGroups, selectedEvents }) {
  return (
    `${selectedEvents.length} evento(s) nos slides: ${bigEvents.length} em tela cheia e ` +
    `${selectedEvents.length - bigEvents.length} em ${gridGroups.length} grade(s)`
  );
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
async function generatePreview({
  args,
  config,
  copy,
  root,
  now,
  highlights,
  label,
  ctaUrl,
  siteUrl,
  outputDate,
}) {
  const outDir = args.out
    ? path.resolve(root, args.out)
    : config.previewDir(root, outputDate);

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
    renderCoverSlide({ events: highlights, flyers: coverFlyers, label, copy }),
    'capa',
    { type: 'cover', alt: coverAltText({ label, count: highlights.length, copy }) },
  );

  const qrDataUri = await buildQrDataUri(ctaUrl);
  await write(
    renderCtaSlide({
      url: ctaUrl,
      qrDataUri,
      count: highlights.length,
      label,
      copy,
    }),
    'contracapa',
    { type: 'cta', alt: ctaAltText({ count: highlights.length, siteUrl, copy }) },
  );

  for (const [eventIndex, event] of previewEvents.entries()) {
    const flyer = await loadFlyer(event, root, {
      width: CAROUSEL_WIDTH,
      height: CAROUSEL_HEIGHT,
      quality: 86,
      fit: 'contain',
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

  const windowDates = config.windowDates(highlights, now);

  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        kind: copy.key,
        preview: true,
        window: {
          start: windowDates.start,
          end: windowDates.end,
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

/**
 * Executa o carrossel descrito por `config`:
 * - `scriptName`, `dateHelp`, `outHelp`, `previewHelp`: textos da CLI;
 * - `copy`: textos do layout (`WEEKEND_COPY` ou `TODAY_COPY`);
 * - `defaultDate(now)`: data de referência quando `--date` não é passado;
 * - `select(events, now)`: devolve `{ candidates, sourceCount, emptyMessage }`;
 * - `label(highlights, now)`: rótulo exibido na capa e na legenda;
 * - `mergeRepeated`: mescla o mesmo evento publicado em dias diferentes;
 * - `windowDates(highlights, now)`: intervalo registrado no manifest;
 * - `outputDate(highlights, now)`: pasta padrão de saída;
 * - `outDir(root, date)` e `previewDir(root, date)`: diretórios padrão;
 * - `allOutsideMessage`: erro quando todos os eventos são de outra cidade;
 * - `dryRun` e `final`: mensagens específicas de cada janela.
 */
export async function runCarousel(config) {
  const args = parseArgs(config, process.argv.slice(2));
  const root = process.cwd();
  const now = resolveNow(args.date, config);
  const copy = config.copy || WEEKEND_COPY;
  const siteUrl = String(process.env.SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
  const ctaUrl = agendaUrl(siteUrl, copy);

  const selection = config.select(buildEvents(root), now);
  const rawHighlights = selection.candidates;
  const sourceCount = selection.sourceCount ?? rawHighlights.length;

  if (rawHighlights.length === 0) {
    const message = selection.emptyMessage || 'Nenhum evento na janela. O carrossel não foi gerado.';
    if (args.allowEmpty) {
      console.log(`SKIP: ${message}`);
    } else {
      console.error(message);
    }
    process.exitCode = emptyWindowExitCode(args.allowEmpty);
    return;
  }

  // O mesmo evento publicado em vários dias vira um único slide com o intervalo.
  const outsideHighlights = [];
  const localHighlights = [];

  for (const item of rawHighlights) {
    (isOutsideMaceio(item) ? outsideHighlights : localHighlights).push(item);
  }

  if (localHighlights.length === 0) {
    if (args.allowEmpty) {
      console.log(`SKIP: ${config.allOutsideMessage}`);
    } else {
      console.error(config.allOutsideMessage);
    }
    process.exitCode = emptyWindowExitCode(args.allowEmpty);
    return;
  }

  const highlights = config.mergeRepeated === false
    ? localHighlights
    : mergeRepeatedEvents(localHighlights);
  const label = config.label(highlights, now);
  const outputDate = config.outputDate(highlights, now);

  const allocation = allocateSlides(highlights, { maxSlides: args.maxSlides });
  const caption = buildCaption({
    events: highlights,
    siteUrl,
    maxChars: CAPTION_MAX_CHARS,
    copy,
    label,
  });

  if (args.dryRun) {
    console.log(
      config.dryRun.summary({
        unique: highlights.length,
        source: sourceCount,
        outside: outsideHighlights.length,
      }),
    );
    console.log(allocationSummary(allocation));
    console.log(`Slides: ${allocation.totalSlides}`);

    allocation.slides.forEach((slide, index) => {
      console.log(`  ${slideLabel(slide, index + 1)}`);
    });

    if (allocation.notSelected.length > 0) {
      console.log(
        `  ${allocation.notSelected.length} evento(s) fora dos slides (seguem no site e, se couberem, na legenda).`,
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

  if (args.preview) {
    await generatePreview({
      args,
      config,
      copy,
      root,
      now,
      highlights,
      label,
      ctaUrl,
      siteUrl,
      outputDate,
    });
    return;
  }

  const outDir = args.out ? path.resolve(root, args.out) : config.outDir(root, outputDate);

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

  console.log(
    `Gerando carrossel de ${highlights.length} ${config.progressNoun || 'destaques'} em ${outDir}…`,
  );

  // 1. Capa com faixa de três flyers.
  const coverFlyers = [];
  for (const event of highlights.slice(0, 3)) {
    coverFlyers.push(
      await loadFlyer(event, root, { width: 300, height: 380, quality: 86 }),
    );
  }

  try {
    await renderAndWrite(
      renderCoverSlide({ events: highlights, flyers: coverFlyers, label, copy }),
      'capa',
      {
        type: 'cover',
        eventIds: highlights.slice(0, 3).map((event) => event.id),
        alt: coverAltText({ label, count: highlights.length, copy }),
      },
    );
  } catch (error) {
    console.warn(`  ⚠️ Falha na capa com flyers (${error.message}); tentando sem flyers.`);
    await renderAndWrite(
      renderCoverSlide({ events: highlights, flyers: [], label, copy }),
      'capa',
      {
        type: 'cover',
        eventIds: [],
        alt: coverAltText({ label, count: highlights.length, copy }),
      },
    );
  }

  // 2. Slides individuais.
  for (const event of allocation.bigEvents) {
    const flyer = await loadFlyer(event, root, {
      width: CAROUSEL_WIDTH,
      height: CAROUSEL_HEIGHT,
      quality: 86,
      fit: 'contain',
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

  // 3. Grades com os demais eventos.
  for (const events of allocation.gridGroups) {
    const flyers = [];
    for (const event of events) {
      flyers.push(await loadFlyer(event, root, { width: 485, height: 517, quality: 86 }));
    }
    const meta = {
      type: 'grid',
      eventIds: events.map((event) => event.id),
      alt: gridAltText(events, copy),
    };
    const element = (images) =>
      renderGridSlide({
        events,
        flyers: images,
        index: slideIndex + 1,
        total: allocation.totalSlides,
        copy,
      });

    try {
      await renderAndWrite(element(flyers), 'grade', meta);
    } catch (error) {
      console.warn(`  ⚠️ Falha na grade com flyers (${error.message}); usando fallback.`);
      await renderAndWrite(element([]), 'grade', meta);
    }
  }

  // 4. CTA com QR code.
  const qrDataUri = await buildQrDataUri(ctaUrl);
  await renderAndWrite(
    renderCtaSlide({
      url: ctaUrl,
      qrDataUri,
      count: highlights.length,
      label,
      copy,
    }),
    'cta',
    { type: 'cta', alt: ctaAltText({ count: highlights.length, siteUrl, copy }) },
  );

  if (renderedSlides.length !== allocation.totalSlides) {
    throw new Error(
      `Foram gerados ${renderedSlides.length} slides, mas a alocação previa ${allocation.totalSlides}.`,
    );
  }

  fs.writeFileSync(path.join(outDir, 'caption.txt'), caption.text, 'utf8');

  const altText = renderedSlides.map((slide) => `${slide.file}\n${slide.alt}`).join('\n\n');
  fs.writeFileSync(path.join(outDir, 'alt-text.txt'), `${altText}\n`, 'utf8');

  const selectedIds = new Set(allocation.selectedEvents.map((event) => event.id));
  const windowDates = config.windowDates(highlights, now);

  const manifest = {
    generatedAt: new Date().toISOString(),
    kind: copy.key,
    referenceDate: todayISO(now),
    window: {
      start: windowDates.start,
      end: windowDates.end,
      label,
    },
    siteUrl,
    agendaUrl: ctaUrl,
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
    selected: allocation.selectedEvents.length,
    highlightSlides: allocation.bigEvents.length,
    gridSlides: allocation.gridGroups.length,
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
  console.log(`  ${config.final.highlights(highlights.length)}`);
  console.log(`  ${allocationSummary(allocation)}`);
  console.log(
    `  ${allocation.notSelected.length} evento(s) fora dos slides`,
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
