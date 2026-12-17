/**
 * Sincroniza perfis e atualiza os eventos do Instagram.
 *
 * Fluxo:
 *   aba "Perfis" (Google Sheets) -> novos perfis -> Apify details -> merge
 *   -> instagram-profiles.json -> pipeline de posts -> eventos + imagens
 *
 * Uso:
 *   npm run sync:instagram
 *   npm run sync:instagram -- --dry-run
 *   npm run sync:instagram -- --refresh-profiles
 *   npm run sync:instagram -- --prune
 *   npm run sync:instagram -- --skip-posts
 */
import path from 'path';

import { loadLocalEnv, PROJECT_ROOT } from '../lib/env.js';
import { runActor } from '../lib/apify-client.js';
import { loadJson, saveJson } from '../lib/normalize.js';
import { loadProfileUsernames } from '../lib/profile-sheet.js';
import {
  MAX_NEW_PER_RUN,
  MAX_PROFILES,
  mergeMetadata,
  mergeProfiles,
  normalizeUsername,
} from '../lib/profile-sync.js';
import { runPipeline } from './instagram-pipeline.js';

const PROFILES_FILE = path.join(PROJECT_ROOT, 'scripts', 'ingest', 'instagram-profiles.json');
const METADATA_FILE = path.join(PROJECT_ROOT, 'scripts', 'ingest', 'profile-metadata.json');

const DEFAULT_ACTOR_ID = 'shu8hvrXbJbY3Eb9W';

function resolveLimit(name, fallback) {
  const raw = process.env[name];
  if (!raw) return fallback;

  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} inválido: "${raw}". Use um número inteiro positivo.`);
  }

  return value;
}

function parseArgs(argv) {
  const args = {
    dryRun: false,
    refreshProfiles: false,
    prune: false,
    skipPosts: false,
    backfillNew: false,
    profile: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--refresh-profiles') args.refreshProfiles = true;
    else if (arg === '--prune') args.prune = true;
    else if (arg === '--skip-posts') args.skipPosts = true;
    else if (arg === '--backfill-new') args.backfillNew = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--profile') args.profile = normalizeUsername(argv[++i] || '');
    else if (arg.startsWith('--profile=')) args.profile = normalizeUsername(arg.split('=')[1]);
    else throw new Error(`Argumento desconhecido: ${arg}`);
  }

  return args;
}

function printHelp() {
  console.log(`Uso: npm run sync:instagram -- [opções]

Opções:
  --dry-run            Mostra o que mudaria; não grava configuração, eventos nem imagens
  --refresh-profiles   Rebusca os detalhes de todos os perfis da aba
  --prune              Desativa perfis que não estão mais na aba Perfis
  --skip-posts         Sincroniza apenas os perfis, sem buscar posts
  --backfill-new       Busca posts dos perfis novos (janela de 7 dias) e processa
  --profile USER       Executa o pipeline de posts apenas para um perfil
  -h, --help           Mostra esta ajuda`);
}

async function fetchProfileDetails({ token, actorId, usernames }) {
  if (usernames.length === 0) return {};

  console.log(`🔎 Apify details: ${usernames.length} perfil(is)...`);

  const items = await runActor({
    token,
    actorId,
    input: {
      directUrls: usernames.map((username) => `https://www.instagram.com/${username}`),
      resultsType: 'details',
    },
  });

  const candidates = new Set(usernames);
  const details = {};

  for (const item of items) {
    const username =
      normalizeUsername(item?.username) || normalizeUsername(item?.inputUrl) || '';

    if (username && candidates.has(username)) {
      details[username] = item;
    }
  }

  console.log(`   ↳ ${Object.keys(details).length} detalhe(s) recebido(s)`);
  return details;
}

async function main() {
  loadLocalEnv();

  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  const token = process.env.APIFY_TOKEN;
  if (!token) {
    throw new Error('APIFY_TOKEN não definido. Configure no .env ou como variável de ambiente.');
  }

  const actorId = process.env.APIFY_ACTOR_ID || DEFAULT_ACTOR_ID;

  const maxProfiles = resolveLimit('MAX_PROFILES', MAX_PROFILES);
  const maxNewPerRun = resolveLimit('MAX_NEW_PER_RUN', MAX_NEW_PER_RUN);

  const {
    usernames: sourceUsernames,
    ignored,
    sheetName,
  } = await loadProfileUsernames();

  if (ignored.length > 0) {
    console.warn(`⚠️ ${ignored.length} linha(s) ignorada(s) na aba "${sheetName}":`);
    for (const line of ignored) console.warn(`   - ${line}`);
  }

  if (sourceUsernames.length === 0) {
    throw new Error(`Nenhum perfil válido encontrado na aba "${sheetName}".`);
  }

  const config = loadJson(PROFILES_FILE, { profiles: [] });
  const existingProfiles = Array.isArray(config.profiles) ? config.profiles : [];
  const metadata = loadJson(METADATA_FILE, {});

  const existingUsernames = new Set(
    existingProfiles.map((profile) => normalizeUsername(profile?.username)).filter(Boolean),
  );
  const knownMetadata = new Set(Object.keys(metadata).map((username) => normalizeUsername(username)));

  const newUsernames = sourceUsernames.filter((username) => !existingUsernames.has(username));
  const newToAdd = newUsernames.slice(0, maxNewPerRun);
  const existingMissingMetadata = sourceUsernames.filter(
    (username) => existingUsernames.has(username) && !knownMetadata.has(username),
  );

  const fetchCandidates = args.refreshProfiles
    ? sourceUsernames
    : [...newToAdd, ...existingMissingMetadata];

  console.log(`🚀 Sync Instagram — ${sourceUsernames.length} perfil(is) na aba "${sheetName}"`);
  console.log(
    `   Config atual: ${existingProfiles.length} | Novos: ${newUsernames.length} | ` +
      `Detalhes a buscar: ${fetchCandidates.length}`,
  );
  console.log(`   Modo: ${args.dryRun ? 'dry-run' : 'gravação'}${args.prune ? ' | prune' : ''}`);

  let detailsByUsername = {};

  if (fetchCandidates.length > 0) {
    try {
      detailsByUsername = await fetchProfileDetails({ token, actorId, usernames: fetchCandidates });
    } catch (error) {
      console.warn(`⚠️ Falha ao buscar detalhes dos perfis: ${error.message}`);
      console.warn('   Continuando com a configuração existente.');
    }
  }

  const result = mergeProfiles({
    existing: existingProfiles,
    detailsByUsername,
    sourceUsernames,
    options: { prune: args.prune, maxProfiles, maxNewPerRun },
  });

  const nextMetadata = mergeMetadata(metadata, detailsByUsername);
  const nextConfig = { ...config, profiles: result.profiles };

  const configChanged = JSON.stringify(nextConfig) !== JSON.stringify(config);
  const metadataChanged = JSON.stringify(nextMetadata) !== JSON.stringify(metadata);

  if (!args.dryRun) {
    if (configChanged) saveJson(PROFILES_FILE, nextConfig);
    if (metadataChanged) saveJson(METADATA_FILE, nextMetadata);
  }

  if (result.added.length > 0) {
    console.log(`\n✅ Novos perfis: ${result.added.map((username) => `@${username}`).join(', ')}`);
    console.log(
      `   ℹ️ Backfill opcional de posts antigos: npm run fetch:instagram -- ` +
        `--profiles ${result.added.join(',')} --since '7 days' --dry-run`,
    );
    for (const username of result.added) {
      const profile = result.profiles.find((item) => item.username === username);
      if (profile?.needsReview) {
        console.log(`   ⚠️ @${username}: categoria/local inferidos; revise o perfil.`);
      }
    }
  } else {
    console.log('\n✅ Nenhum perfil novo.');
  }

  if (result.skippedNew.length > 0) {
    console.log(
      `   ⏳ ${result.skippedNew.length} perfil(is) ficaram para a próxima execução ` +
        `(limite de ${maxNewPerRun}/rodada): ` +
        result.skippedNew.map((username) => `@${username}`).join(', '),
    );
  }

  if (result.pruned.length > 0) {
    console.log(`   ⏸️ Desativados (fora da lista): ${result.pruned.map((u) => `@${u}`).join(', ')}`);
  }

  for (const warning of result.warnings) console.warn(`   ⚠️ ${warning}`);

  const totalProfiles = result.profiles.length;
  const activeProfiles = result.profiles.filter((profile) => profile.enabled !== false).length;

  if (totalProfiles > maxProfiles) {
    throw new Error(`Limite de ${maxProfiles} perfis excedido (${totalProfiles}).`);
  }

  console.log(
    `\n📋 Perfis: ${totalProfiles} no total, ${activeProfiles} ativo(s). ` +
      `Config ${configChanged ? 'atualizada' : 'sem mudanças'}; ` +
      `metadata ${metadataChanged ? 'atualizada' : 'sem mudanças'}.`,
  );

  if (args.skipPosts) {
    console.log('⏭️  Posts não processados (--skip-posts).');
    return;
  }

  if (args.backfillNew) {
    const newProfiles = result.profiles.filter(
      (profile) =>
        profile.enabled !== false && result.added.includes(profile.username),
    );

    if (newProfiles.length === 0) {
      console.log('⏭️  Nenhum perfil novo para backfill.');
      return;
    }

    console.log(
      `\n🕘 Backfill de 7 dias: ${newProfiles
        .map((profile) => `@${profile.username}`)
        .join(', ')}`,
    );
    await runPipeline({
      dryRun: args.dryRun,
      profiles: newProfiles,
      since: '7 days',
    });
    return;
  }

  await runPipeline({
    dryRun: args.dryRun,
    profile: args.profile,
    profiles: result.profiles,
  });
}

main().catch((error) => {
  console.error('❌ Erro fatal:', error.message);
  process.exit(1);
});
