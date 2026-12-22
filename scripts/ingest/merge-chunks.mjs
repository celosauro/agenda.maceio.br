/**
 * Mescla os resultados parciais produzidos pelos jobs da matrix.
 *
 * Cada job grava, em seu próprio diretório:
 *   events.json  -> eventos novos daquele lote
 *   cache.json   -> apenas entradas de cache novas/atualizadas
 *   images/      -> imagens baixadas pelo lote
 *   report.json  -> resultado da leitura (só no modo de rodada)
 *
 * Este script une tudo com os dados já versionados, recalcula os destaques do
 * próximo fim de semana e faz a limpeza final.
 *
 * Uso:
 *   node scripts/ingest/merge-chunks.mjs
 *   node scripts/ingest/merge-chunks.mjs --chunks-dir scripts/ingest/.chunk-output
 *   node scripts/ingest/merge-chunks.mjs --round-plan plano.json
 *   node scripts/ingest/merge-chunks.mjs --dry-run
 */
import fs from 'fs';
import path from 'path';

import { loadLocalEnv, PROJECT_ROOT } from '../lib/env.js';
import { mergeCaches, resolvePostConflicts, summarizeReports } from '../lib/chunk.js';
import { advanceState, normalizeState } from '../lib/collection-state.mjs';
import { markWeekendHighlights } from '../lib/highlights.mjs';
import { filterLocalEvents } from '../lib/local-events.mjs';
import {
  dedupeEvents,
  loadJson,
  pruneEvents,
  removeOrphanImages,
  saveJson,
} from '../lib/normalize.js';

const DEFAULT_CHUNKS_DIR = path.join(PROJECT_ROOT, 'scripts', 'ingest', '.chunk-output');
const EVENTS_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'instagram-events.json');
const CACHE_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'instagram-cache.json');
const IMAGES_DIR = path.join(PROJECT_ROOT, 'public', 'images', 'instagram');
const STATE_FILE = path.join(PROJECT_ROOT, 'scripts', 'ingest', 'collection-state.json');

const PATH_OPTIONS = {
  '--chunks-dir': 'chunksDir',
  '--round-plan': 'roundPlan',
  '--state': 'state',
  '--events': 'events',
  '--cache': 'cache',
  '--images-dir': 'imagesDir',
};

function parseArgs(argv) {
  const args = {
    chunksDir: DEFAULT_CHUNKS_DIR,
    roundPlan: null,
    state: STATE_FILE,
    events: EVENTS_FILE,
    cache: CACHE_FILE,
    imagesDir: IMAGES_DIR,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (PATH_OPTIONS[arg]) args[PATH_OPTIONS[arg]] = argv[++i];
    else if (arg.startsWith('--chunks-dir=')) args.chunksDir = arg.split('=')[1];
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`Argumento desconhecido: ${arg}`);
  }

  return args;
}

function printHelp() {
  console.log(`Uso: node scripts/ingest/merge-chunks.mjs [opções]

Opções:
  --chunks-dir DIR  Diretório com os artefatos dos lotes (padrão: scripts/ingest/.chunk-output)
  --round-plan F    Plano da rodada; avança o estado da coleta e escreve o resumo
  --state F         Estado da coleta (padrão: scripts/ingest/collection-state.json)
  --events F        Eventos (padrão: src/data/instagram-events.json)
  --cache F         Cache (padrão: src/data/instagram-cache.json)
  --images-dir DIR  Imagens (padrão: public/images/instagram)
  --dry-run         Mostra o que seria mesclado, sem gravar
  -h, --help        Mostra esta ajuda`);
}

function readIfExists(file, fallback) {
  return fs.existsSync(file) ? loadJson(file, fallback) : fallback;
}

function findImagesDir(dir) {
  // Formato padrão (pipeline com --chunk-out): <chunk>/images
  const direct = path.join(dir, 'images');
  if (fs.existsSync(direct)) return direct;

  // Formato de artefato com caminho completo: <chunk>/public/images/instagram
  const nested = path.join(dir, 'public', 'images', 'instagram');
  if (fs.existsSync(nested)) return nested;

  return null;
}

/**
 * Coleta os resultados de cada lote dentro de `chunksDir`.
 * Aceita tanto `chunksDir/<lote>/events.json` quanto `chunksDir/events.json`.
 */
function collectChunks(chunksDir) {
  const result = { lots: [], images: [], reports: [] };

  if (!fs.existsSync(chunksDir)) return result;

  const consider = (dir) => {
    const eventsFile = path.join(dir, 'events.json');
    const cacheFile = path.join(dir, 'cache.json');

    if (fs.existsSync(eventsFile) || fs.existsSync(cacheFile)) {
      const events = readIfExists(eventsFile, []);
      const cache = readIfExists(cacheFile, {});
      result.lots.push({
        events: Array.isArray(events) ? events : [],
        cache: cache && typeof cache === 'object' && !Array.isArray(cache) ? cache : {},
      });
    }

    const reportFile = path.join(dir, 'report.json');
    if (fs.existsSync(reportFile)) {
      const report = loadJson(reportFile, null);
      if (report) result.reports.push(report);
    }

    const imagesDir = findImagesDir(dir);
    if (imagesDir) result.images.push(imagesDir);
  };

  // Formato mesclado: arquivos soltos na raiz de `chunksDir`.
  if (
    fs.existsSync(path.join(chunksDir, 'events.json')) ||
    fs.existsSync(path.join(chunksDir, 'cache.json'))
  ) {
    consider(chunksDir);
  }

  // Formato padrão: um subdiretório por artefato (`chunk-0/events.json`).
  for (const entry of fs.readdirSync(chunksDir, { withFileTypes: true })) {
    if (entry.isDirectory()) consider(path.join(chunksDir, entry.name));
  }

  return result;
}

function copyImages(imageDirs, destDir) {
  if (imageDirs.length === 0) return 0;

  fs.mkdirSync(destDir, { recursive: true });
  let copied = 0;

  for (const dir of imageDirs) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || entry.name === '.gitkeep') continue;

      fs.copyFileSync(path.join(dir, entry.name), path.join(destDir, entry.name));
      copied += 1;
    }
  }

  return copied;
}

function main() {
  loadLocalEnv();

  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  const chunksDir = path.resolve(args.chunksDir);
  const { lots, images, reports } = collectChunks(chunksDir);

  if (lots.length === 0) {
    if (args.dryRun) {
      console.log('🧪 Dry-run: nenhum lote para mesclar.');
      return;
    }

    throw new Error(`Nenhum resultado de lote encontrado em ${chunksDir}.`);
  }

  const plan = args.roundPlan ? JSON.parse(fs.readFileSync(args.roundPlan, 'utf-8')) : null;
  const baseEvents = readIfExists(args.events, []);
  const baseCache = readIfExists(args.cache, {});

  const resolved = resolvePostConflicts(baseEvents, baseCache, lots);

  const mergedEvents = markWeekendHighlights(
    dedupeEvents(filterLocalEvents(pruneEvents(resolved.events, 365))).sort(
      (a, b) => String(a.date).localeCompare(String(b.date)),
    ),
  );

  const mergedCache = mergeCaches(baseCache, [resolved.cache]);
  const highlighted = mergedEvents.filter((event) => event.destaque === 'sim').length;

  console.log(`📦 Lotes encontrados: ${lots.length} lote(s), ${images.length} pasta(s) de imagem`);
  console.log(`   Eventos: ${baseEvents.length} (base) + ${lots.reduce((total, lot) => total + lot.events.length, 0)} (lotes) → ${mergedEvents.length}`);
  console.log(`   Destaques do próximo fim de semana: ${highlighted}`);
  console.log(`   Cache: ${Object.keys(mergedCache).length} entrada(s)`);

  if (plan) {
    const summary = summarizeReports(reports, plan);
    console.log(`\n${summary}`);
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`, 'utf-8');
    }
  }

  if (args.dryRun) {
    console.log('\n🧪 Dry-run: nenhum arquivo foi gravado.');
    return;
  }

  saveJson(args.events, mergedEvents);
  saveJson(args.cache, mergedCache);

  const copied = copyImages(images, args.imagesDir);
  const removed = removeOrphanImages(args.imagesDir, mergedEvents);

  // Por último: a janela só avança com eventos, cache e imagens já gravados.
  if (plan) {
    const state = normalizeState(readIfExists(args.state, null));
    saveJson(args.state, advanceState(state, { round: plan.round, dayPlan: plan.dayPlan, reports }));
  }

  console.log(`   Imagens copiadas: ${copied}`);
  console.log(`   Imagens órfãs removidas: ${removed}`);
  console.log(`\n✅ Eventos salvos em ${args.events}`);
  console.log(`✅ Cache salvo em ${args.cache}`);
}

try {
  main();
} catch (error) {
  console.error(`❌ Falha ao mesclar lotes: ${error.message}`);
  process.exit(1);
}
