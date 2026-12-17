/**
 * Sincroniza a aba `Posts` (posts curados) do Google Sheets.
 *
 * A aba lista posts específicos de perfis que não ficam em Maceió, mas que
 * anunciam eventos na cidade de forma sazonal. O resultado é gravado em
 * `src/data/curated-posts.json`, consumido pelo pipeline com `--curated-posts`.
 *
 * Uso:
 *   npm run sync:curated-posts
 *   npm run sync:curated-posts -- --dry-run
 *
 * A aba aceita cabeçalho opcional. Sem cabeçalho, a ordem das colunas é:
 * url, perfil, categoria, local, endereco, observacao, expira_em, ativo.
 */
import path from 'node:path';

import {
  buildCuratedPosts,
  loadCuratedPosts,
} from '../lib/curated-posts.js';
import { loadLocalEnv, PROJECT_ROOT } from '../lib/env.js';
import { loadJson, saveJson, todayInMaceio } from '../lib/normalize.js';
import {
  CURATED_POST_HEADERS,
  fetchCuratedPostRows,
  resolveCuratedSheetConfig,
  writeCuratedPostSheet,
} from '../lib/profile-sheet.js';

const CURATED_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'curated-posts.json');
const PROFILES_FILE = path.join(PROJECT_ROOT, 'scripts', 'ingest', 'instagram-profiles.json');

function parseArgs(argv) {
  const args = { dryRun: false, help: false };

  for (const arg of argv) {
    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`Argumento desconhecido: ${arg}`);
  }

  return args;
}

function printHelp() {
  console.log(`Uso: npm run sync:curated-posts -- [opções]

Opções:
  --dry-run   Mostra o que mudaria, sem gravar nem criar a aba
  -h, --help  Mostra esta ajuda`);
}

function reportList(title, items, format) {
  if (items.length === 0) return;
  console.log(`   ${title}: ${items.length}`);
  for (const item of items.slice(0, 10)) console.log(`     - ${format(item)}`);
  if (items.length > 10) console.log(`     … e mais ${items.length - 10}`);
}

async function main() {
  loadLocalEnv();

  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const config = resolveCuratedSheetConfig();
  const monitoredProfiles = loadJson(PROFILES_FILE, { profiles: [] }).profiles || [];

  let rows = [];
  let created = false;

  try {
    rows = await fetchCuratedPostRows(config);
  } catch (error) {
    if (/Aba ".*" não encontrada|unable to parse range/i.test(error.message)) {
      if (!args.dryRun) {
        const result = await writeCuratedPostSheet(config);
        created = result.created;
      }
      rows = [];
    } else {
      throw error;
    }
  }

  // Aba vazia (ou recém-criada): grava o cabeçalho para orientar a curadoria.
  if (rows.length === 0 && !args.dryRun) {
    await writeCuratedPostSheet(config);
    rows = [CURATED_POST_HEADERS];
  }

  const today = todayInMaceio();
  const parsed = buildCuratedPosts({ rows, monitoredProfiles, today });
  const next = {
    sheet: config.sheetName,
    profiles: parsed.profiles,
    posts: parsed.posts,
  };

  const previous = loadCuratedPosts(CURATED_FILE);
  const previousComparable = {
    sheet: previous.sheet,
    profiles: previous.profiles,
    posts: previous.posts,
  };
  const changed = JSON.stringify(next) !== JSON.stringify(previousComparable);

  console.log(`📄 Aba "${config.sheetName}"${created ? ' (criada)' : ''}`);
  console.log(
    `   Posts ativos: ${parsed.posts.length} | Perfis de contexto: ${parsed.profiles.length} | Hoje: ${today}`,
  );
  console.log(`   JSON: ${changed ? 'será atualizado' : 'sem mudanças'} (${CURATED_FILE})`);

  reportList('Ignorados', parsed.ignored, (item) => `linha ${item.row}: ${item.reason}`);
  reportList('Expirados', parsed.expired, (item) => `linha ${item.row}: expirou em ${item.expiresAt}`);
  reportList('Duplicados', parsed.duplicates, (item) => `linha ${item.row}: ${item.value}`);

  for (const warning of parsed.warnings) console.warn(`   ⚠️ ${warning}`);

  if (args.dryRun) {
    console.log('\n🔍 dry-run: nada foi gravado.');
    if (parsed.posts.length > 0) {
      console.log(JSON.stringify(next, null, 2));
    }
    return;
  }

  if (changed) {
    saveJson(CURATED_FILE, next);
    console.log(`\n✅ Posts curados salvos em ${CURATED_FILE}`);
  } else {
    console.log('\n✅ Nenhuma mudança nos posts curados.');
  }
}

main().catch((error) => {
  console.error('❌ Erro ao sincronizar posts curados:', error.message);
  process.exit(1);
});
