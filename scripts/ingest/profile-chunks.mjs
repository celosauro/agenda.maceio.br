/**
 * Calcula os lotes de perfis usados pela matrix do GitHub Actions.
 *
 * Uso:
 *   node scripts/ingest/profile-chunks.mjs
 *   node scripts/ingest/profile-chunks.mjs --size 25
 *   node scripts/ingest/profile-chunks.mjs --github-output
 *
 * Saída (stdout): JSON com `size`, `total`, `profiles` e `chunks`.
 * Com `--github-output`, também escreve `chunks`, `total` e `profiles` no
 * arquivo apontado por `$GITHUB_OUTPUT`.
 */
import fs from 'fs';
import path from 'path';

import { loadLocalEnv, PROJECT_ROOT } from '../lib/env.js';
import { chunkArray, resolveChunkSize } from '../lib/chunk.js';
import { normalizeUsername } from '../lib/profile-sync.js';

const PROFILES_FILE = path.join(PROJECT_ROOT, 'scripts', 'ingest', 'instagram-profiles.json');

function parseArgs(argv) {
  const args = { size: null, githubOutput: false, help: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--size') args.size = argv[++i];
    else if (arg.startsWith('--size=')) args.size = arg.split('=')[1];
    else if (arg === '--github-output') args.githubOutput = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`Argumento desconhecido: ${arg}`);
  }

  return args;
}

function printHelp() {
  console.log(`Uso: node scripts/ingest/profile-chunks.mjs [opções]

Opções:
  --size N         Perfis por lote (padrão: APIFY_PROFILE_CHUNK_SIZE ou 25)
  --github-output  Escreve chunks/total em $GITHUB_OUTPUT
  -h, --help       Mostra esta ajuda`);
}

function loadActiveUsernames() {
  if (!fs.existsSync(PROFILES_FILE)) {
    throw new Error(`Arquivo de perfis não encontrado: ${PROFILES_FILE}`);
  }

  const data = JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf-8'));

  return (data.profiles || [])
    .filter((profile) => profile.enabled !== false)
    .map((profile) => normalizeUsername(profile?.username))
    .filter(Boolean);
}

function main() {
  loadLocalEnv();

  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  const size = resolveChunkSize(args.size ?? process.env.APIFY_PROFILE_CHUNK_SIZE);
  const usernames = loadActiveUsernames();
  const chunks = chunkArray(usernames, size);

  if (chunks.length === 0) {
    throw new Error('Nenhum perfil ativo encontrado para dividir em lotes.');
  }

  const payload = {
    size,
    profiles: usernames.length,
    total: chunks.length,
    chunks,
  };

  if (args.githubOutput) {
    const outputFile = process.env.GITHUB_OUTPUT;
    if (!outputFile) {
      console.warn('⚠️ --github-output definido, mas GITHUB_OUTPUT não existe.');
    } else {
      fs.appendFileSync(
        outputFile,
        `chunks=${JSON.stringify(chunks)}\ntotal=${chunks.length}\nprofiles=${usernames.length}\n`,
        'utf-8',
      );
    }
  }

  console.log(JSON.stringify(payload, null, 2));
}

try {
  main();
} catch (error) {
  console.error(`❌ Erro ao calcular lotes: ${error.message}`);
  process.exit(1);
}
