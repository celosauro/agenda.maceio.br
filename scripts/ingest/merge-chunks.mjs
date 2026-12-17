/**
 * Mescla os resultados parciais produzidos pelos jobs da matrix.
 *
 * Cada job grava, em seu próprio diretório:
 *   events.json  -> eventos novos daquele lote
 *   cache.json   -> apenas entradas de cache novas/atualizadas
 *   images/      -> imagens baixadas pelo lote
 *
 * Este script une tudo com os dados já versionados, recalcula os destaques do
 * próximo fim de semana e faz a limpeza final.
 *
 * Uso:
 *   node scripts/ingest/merge-chunks.mjs
 *   node scripts/ingest/merge-chunks.mjs --chunks-dir scripts/ingest/.chunk-output
 *   node scripts/ingest/merge-chunks.mjs --dry-run
 */
import fs from 'fs';
import path from 'path';

import { loadLocalEnv, PROJECT_ROOT } from '../lib/env.js';
import { mergeCaches } from '../lib/chunk.js';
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

function parseArgs(argv) {
  const args = {
    chunksDir: DEFAULT_CHUNKS_DIR,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--chunks-dir') args.chunksDir = argv[++i];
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
  const result = { events: [], caches: [], images: [] };

  if (!fs.existsSync(chunksDir)) return result;

  const consider = (dir) => {
    const eventsFile = path.join(dir, 'events.json');
    const cacheFile = path.join(dir, 'cache.json');

    if (fs.existsSync(eventsFile)) {
      const events = loadJson(eventsFile, []);
      if (Array.isArray(events)) result.events.push(...events);
    }

    if (fs.existsSync(cacheFile)) {
      result.caches.push(loadJson(cacheFile, {}));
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
  const { events: chunkEvents, caches, images } = collectChunks(chunksDir);

  if (chunkEvents.length === 0 && caches.length === 0) {
    if (args.dryRun) {
      console.log('🧪 Dry-run: nenhum lote para mesclar.');
      return;
    }

    throw new Error(`Nenhum resultado de lote encontrado em ${chunksDir}.`);
  }

  const baseEvents = readIfExists(EVENTS_FILE, []);
  const baseCache = readIfExists(CACHE_FILE, {});

  const mergedEvents = markWeekendHighlights(
    dedupeEvents(filterLocalEvents(pruneEvents([...baseEvents, ...chunkEvents], 365))).sort(
      (a, b) => String(a.date).localeCompare(String(b.date)),
    ),
  );

  const mergedCache = mergeCaches(baseCache, caches);
  const highlighted = mergedEvents.filter((event) => event.destaque === 'sim').length;

  console.log(`📦 Lotes encontrados: ${caches.length} cache(s), ${images.length} pasta(s) de imagem`);
  console.log(`   Eventos: ${baseEvents.length} (base) + ${chunkEvents.length} (lotes) → ${mergedEvents.length}`);
  console.log(`   Destaques do próximo fim de semana: ${highlighted}`);
  console.log(`   Cache: ${Object.keys(mergedCache).length} entrada(s)`);

  if (args.dryRun) {
    console.log('\n🧪 Dry-run: nenhum arquivo foi gravado.');
    return;
  }

  saveJson(EVENTS_FILE, mergedEvents);
  saveJson(CACHE_FILE, mergedCache);

  const copied = copyImages(images, IMAGES_DIR);
  const removed = removeOrphanImages(IMAGES_DIR, mergedEvents);

  console.log(`   Imagens copiadas: ${copied}`);
  console.log(`   Imagens órfãs removidas: ${removed}`);
  console.log(`\n✅ Eventos salvos em ${EVENTS_FILE}`);
  console.log(`✅ Cache salvo em ${CACHE_FILE}`);
}

try {
  main();
} catch (error) {
  console.error(`❌ Falha ao mesclar lotes: ${error.message}`);
  process.exit(1);
}
