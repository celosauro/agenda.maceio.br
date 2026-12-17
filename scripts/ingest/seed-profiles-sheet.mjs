/**
 * Semeia a aba "Perfis" do Google Sheets com os perfis já monitorados.
 *
 * Lê scripts/ingest/instagram-profiles.json, une com o que já existe na planilha
 * (preservando a ordem atual) e grava uma URL por linha.
 *
 * Uso:
 *   npm run seed:profiles-sheet -- --dry-run
 *   npm run seed:profiles-sheet
 *
 * Requer uma conta de serviço com acesso de edição à planilha.
 */
import path from 'path';

import { loadLocalEnv, PROJECT_ROOT } from '../lib/env.js';
import { loadJson } from '../lib/normalize.js';
import { normalizeUsername } from '../lib/profile-sync.js';
import {
  fetchProfileRows,
  mergeProfileList,
  parseProfileRows,
  resolveSheetConfig,
  writeProfileSheet,
} from '../lib/profile-sheet.js';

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
  console.log(`Uso: npm run seed:profiles-sheet -- [opções]

Opções:
  --dry-run   Mostra o que seria gravado, sem alterar a planilha
  -h, --help  Mostra esta ajuda`);
}

function loadConfigUsernames() {
  const config = loadJson(PROFILES_FILE, { profiles: [] });
  const profiles = Array.isArray(config.profiles) ? config.profiles : [];

  return profiles.map((profile) => normalizeUsername(profile?.username)).filter(Boolean);
}

async function readSheetUsernames(sheetConfig) {
  try {
    const rows = await fetchProfileRows(sheetConfig);
    return parseProfileRows(rows).usernames;
  } catch (error) {
    // A aba ainda não existe: o seed vai criá-la.
    if (/Aba ".*" não encontrada|unable to parse range/i.test(error.message)) return [];
    throw error;
  }
}

async function main() {
  loadLocalEnv();

  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  const sheetConfig = resolveSheetConfig();
  const configUsernames = loadConfigUsernames();

  if (configUsernames.length === 0) {
    throw new Error(`Nenhum perfil encontrado em ${PROFILES_FILE}.`);
  }

  const sheetUsernames = await readSheetUsernames(sheetConfig);
  const merged = mergeProfileList(sheetUsernames, configUsernames);

  const added = merged.filter((username) => !sheetUsernames.includes(username));

  console.log(`📄 Aba "${sheetConfig.sheetName}"`);
  console.log(`   Na planilha: ${sheetUsernames.length} | Config: ${configUsernames.length}`);
  console.log(`   Resultado: ${merged.length} perfil(is) | Novos a gravar: ${added.length}`);
  if (added.length > 0) console.log(`   Novos: ${added.map((u) => `@${u}`).join(', ')}`);

  if (args.dryRun) {
    console.log('\n🔍 dry-run: nada foi gravado.');
    for (const username of merged) console.log(`   https://www.instagram.com/${username}/`);
    return;
  }

  const result = await writeProfileSheet({
    ...sheetConfig,
    usernames: merged,
  });

  console.log(
    `\n✅ ${result.written} perfil(is) gravado(s) na aba "${sheetConfig.sheetName}"` +
      `${result.created ? ' (aba criada)' : ''}.`,
  );
}

main().catch((error) => {
  console.error('❌ Erro:', error.message);
  process.exit(1);
});
