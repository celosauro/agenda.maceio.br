#!/usr/bin/env node

/**
 * Gera o carrossel de Instagram com os destaques do próximo fim de semana.
 *
 * A seleção reutiliza `scripts/lib/highlights.mjs`: todos os eventos do fim de
 * semana em America/Maceio entram como destaque. Para caber no limite de 10
 * imagens, os slides usam o evento mais antigo de cada categoria; os demais
 * continuam na legenda e na agenda do site.
 *
 * O fluxo comum (argumentos, preview, renderização e manifest) fica em
 * `scripts/lib/carousel-run.mjs`.
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { WEEKEND_COPY } from '../lib/carousel-copy.mjs';
import { datePart, nextWeekendFriday, weekendLabel } from '../lib/carousel-layout.mjs';
import {
  markWeekendHighlights,
  selectUpcomingWeekend,
  selectWeekendHighlights,
} from '../lib/highlights.mjs';
import { runCarousel } from '../lib/carousel-run.mjs';

const config = {
  scriptName: 'carousel:weekend',
  progressNoun: 'destaques',
  dateHelp: 'Data de referência (padrão: próxima sexta em Maceió)',
  outHelp: 'Diretório de saída (padrão: out/instagram/<sexta>)',
  previewHelp: 'Gera só capa, contra capa e 3 eventos em out/preview/<sexta>',
  copy: WEEKEND_COPY,
  defaultDate: (now) => nextWeekendFriday(now),
  select(events, now) {
    const marked = markWeekendHighlights(events, now);
    const weekend = selectUpcomingWeekend(marked, now);

    if (weekend.length === 0) {
      return {
        candidates: [],
        sourceCount: 0,
        emptyMessage: 'Nenhum evento no próximo fim de semana. O carrossel não foi gerado.',
      };
    }

    return {
      // Sem o corte de 8 da home: o carrossel usa todos os destaques do fim de semana.
      candidates: selectWeekendHighlights(marked, now, Number.POSITIVE_INFINITY),
      sourceCount: weekend.length,
      emptyMessage: 'Nenhum destaque no próximo fim de semana. O carrossel não foi gerado.',
    };
  },
  label: (highlights) => weekendLabel(highlights),
  mergeRepeated: true,
  windowDates(highlights) {
    return {
      start: datePart(highlights[0].date),
      end: datePart(highlights[highlights.length - 1].date),
    };
  },
  outputDate: (highlights) => datePart(highlights[0].date),
  outDir: (root, date) => path.join(root, 'out', 'instagram', date),
  previewDir: (root, date) => path.join(root, 'out', 'preview', date),
  allOutsideMessage:
    'Todos os eventos do próximo fim de semana são de outra cidade. O carrossel não foi gerado.',
  dryRun: {
    summary: ({ unique, source, outside }) =>
      `Destaques: ${unique} único(s) (${source} no fim de semana, ${outside} fora de Maceió)`,
    selected: (count) =>
      `Selecionados: ${count} (o evento mais antigo de cada categoria)`,
    slides: (total, count) => `Slides: ${total} (capa + ${count} categorias + CTA)`,
  },
  final: {
    highlights: (count) => `${count} destaques no fim de semana`,
    selected: (count) => `${count} categorias nos slides (o evento mais antigo de cada)`,
  },
};

function main() {
  return runCarousel(config);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

export { config, main };
