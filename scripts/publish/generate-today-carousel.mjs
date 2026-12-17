#!/usr/bin/env node

/**
 * Gera o carrossel de Instagram "Rola hoje" com os eventos do dia corrente.
 *
 * A seleção usa a mesma janela da página `/eventos-hoje/`: o dia em
 * America/Maceio e, na madrugada (até 06:00), os eventos noturnos da noite
 * anterior que ainda não encerraram. Não depende de curadoria `destaque`:
 * todos os eventos locais do dia entram na legenda.
 *
 * O fluxo comum (argumentos, preview, renderização e manifest) fica em
 * `scripts/lib/carousel-run.mjs`.
 */

import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { TODAY_COPY } from '../lib/carousel-copy.mjs';
import { todayISO } from '../lib/events.mjs';
import { runCarousel } from '../lib/carousel-run.mjs';
import { selectTodayEvents, todayLabel } from '../lib/today-events.mjs';

const config = {
  scriptName: 'carousel:today',
  progressNoun: 'eventos',
  dateHelp: 'Data de referência (padrão: hoje em Maceió)',
  outHelp: 'Diretório de saída (padrão: out/instagram/hoje/<data>)',
  previewHelp: 'Gera só capa, contra capa e 3 eventos em out/preview/hoje/<data>',
  copy: TODAY_COPY,
  defaultDate: (now) => todayISO(now),
  select(events, now) {
    const candidates = selectTodayEvents(events, now);

    return {
      candidates,
      sourceCount: candidates.length,
      emptyMessage: 'Nenhum evento hoje. O carrossel não foi gerado.',
    };
  },
  label: (highlights, now) => todayLabel(now),
  // Duas sessões do mesmo evento no mesmo dia continuam como linhas separadas.
  mergeRepeated: false,
  windowDates: (highlights, now) => ({ start: todayISO(now), end: todayISO(now) }),
  outputDate: (highlights, now) => todayISO(now),
  outDir: (root, date) => path.join(root, 'out', 'instagram', 'hoje', date),
  previewDir: (root, date) => path.join(root, 'out', 'preview', 'hoje', date),
  allOutsideMessage:
    'Todos os eventos de hoje são de outra cidade. O carrossel não foi gerado.',
  dryRun: {
    summary: ({ unique, source, outside }) =>
      `Eventos: ${unique} (${source} hoje, ${outside} fora de Maceió)`,
    selected: (count) =>
      `Selecionados: ${count} (o evento mais antigo de cada categoria)`,
    slides: (total, count) => `Slides: ${total} (capa + ${count} categorias + CTA)`,
  },
  final: {
    highlights: (count) => `${count} evento(s) hoje`,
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
