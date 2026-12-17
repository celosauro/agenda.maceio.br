#!/usr/bin/env node
/**
 * Grava em src/data/instagram-posts.json a entrada de um relatório JSON gerado
 * por `publish-instagram.mjs --report <arquivo>`.
 *
 * Usado pelo workflow de publicação depois de atualizar o main, para reaplicar
 * o estado sem conflito de rebase. Sem stateEntry no relatório (ex.: skip por
 * janela vencida), o estado fica inalterado.
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { PROJECT_ROOT } from '../lib/env.js';
import { applyPublishReport } from '../lib/instagram-publish.mjs';

const DEFAULT_STATE_FILE = 'src/data/instagram-posts.json';

function printHelp() {
  console.log(`Uso: node scripts/publish/record-instagram-publish.mjs <relatório.json> [--state-file ARQ]

  <relatório.json>     Arquivo gerado por publish-instagram.mjs --report
  --state-file ARQ     Estado de idempotência (padrão: ${DEFAULT_STATE_FILE})
  --help               Mostra esta ajuda`);
}

function parseArgs(argv) {
  const args = { report: '', stateFile: DEFAULT_STATE_FILE, help: false };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--state-file') {
      args.stateFile = argv[index + 1];
      index += 1;
    } else if (arg === '--help' || arg === '-h') {
      args.help = true;
    } else if (arg.startsWith('--')) {
      throw new Error(`Argumento desconhecido: ${arg}`);
    } else if (!args.report) {
      args.report = arg;
    } else {
      throw new Error(`Argumento inesperado: ${arg}`);
    }
  }

  if (!args.help) {
    if (!args.report) throw new Error('Informe o relatório JSON.');
    if (!args.stateFile) throw new Error('--state-file exige um caminho.');
  }

  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const result = applyPublishReport({
    reportPath: path.resolve(PROJECT_ROOT, args.report),
    statePath: path.resolve(PROJECT_ROOT, args.stateFile),
  });

  if (result.updated) {
    console.log(`✓ Estado atualizado: ${result.entry.key} → media ${result.entry.mediaId}`);
  } else {
    console.log('↷ Relatório sem stateEntry; estado inalterado.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (error) {
    console.error(`\n✖ ${error.message}\n`);
    process.exitCode = 1;
  }
}

export { parseArgs };
