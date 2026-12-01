/**
 * Busca metadados (details) dos perfis listados em scripts/profiles-to-fetch.md.
 *
 * Uso:
 *   node scripts/fetch-profile-details.js
 *
 * Saída:
 *   scripts/.spike-output/profile-details.json
 */
import fs from 'fs';
import path from 'path';

import { loadLocalEnv, PROJECT_ROOT } from './lib/env.js';
import { runActor } from './lib/apify-client.js';
import { parseProfileUrls } from './lib/profile-sync.js';

const LIST_FILE = path.join(PROJECT_ROOT, 'scripts', 'profiles-to-fetch.md');
const OUTPUT_DIR = path.join(PROJECT_ROOT, 'scripts', '.spike-output');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'profile-details.json');
const DEFAULT_ACTOR_ID = 'shu8hvrXbJbY3Eb9W';

function readProfileUrls(file) {
  if (!fs.existsSync(file)) {
    throw new Error(`Arquivo não encontrado: ${file}`);
  }

  const { usernames, ignored } = parseProfileUrls(fs.readFileSync(file, 'utf-8'));

  if (ignored.length > 0) {
    console.warn(`⚠️ ${ignored.length} linha(s) ignorada(s) em ${file}.`);
  }

  return usernames;
}

function formatNumber(value) {
  return new Intl.NumberFormat('pt-BR').format(Number(value) || 0);
}

async function main() {
  loadLocalEnv();

  const token = process.env.APIFY_TOKEN;
  const actorId = process.env.APIFY_ACTOR_ID || DEFAULT_ACTOR_ID;

  if (!token) {
    throw new Error('APIFY_TOKEN não definido. Configure no .env.');
  }

  const usernames = readProfileUrls(LIST_FILE);

  if (usernames.length === 0) {
    throw new Error(`Nenhum perfil encontrado em ${LIST_FILE}.`);
  }

  console.log(`🔎 Buscando detalhes de ${usernames.length} perfil(is)...`);

  const items = await runActor({
    token,
    actorId,
    input: {
      directUrls: usernames.map((username) => `https://www.instagram.com/${username}`),
      resultsType: 'details',
    },
  });

  const byUsername = new Map(
    items
      .filter((item) => item?.username)
      .map((item) => [String(item.username).toLowerCase(), item]),
  );

  const profiles = usernames.map((username) => {
    const item = byUsername.get(username);

    if (!item) {
      return { username, found: false, error: 'não retornado pelo actor' };
    }

    return {
      username,
      found: true,
      fullName: item.fullName || '',
      biography: item.biography || '',
      followersCount: item.followersCount ?? null,
      followsCount: item.followsCount ?? null,
      postsCount: item.postsCount ?? null,
      verified: Boolean(item.verified),
      private: Boolean(item.private),
      businessCategoryName: item.businessCategoryName || '',
      profilePicUrl: item.profilePicUrl || '',
      url: item.url || `https://www.instagram.com/${username}/`,
    };
  });

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, `${JSON.stringify(profiles, null, 2)}\n`, 'utf-8');

  console.log('\n📊 Perfis');
  console.log('─'.repeat(110));

  for (const profile of profiles) {
    if (!profile.found) {
      console.log(`❌ @${profile.username}: ${profile.error}`);
      continue;
    }

    const bio = profile.biography.replace(/\s+/g, ' ').trim().slice(0, 70);
    console.log(
      `✅ @${profile.username} | ${profile.fullName || '(sem nome)'} | ` +
        `${formatNumber(profile.followersCount)} seguidores | ` +
        `${formatNumber(profile.postsCount)} posts`,
    );
    if (profile.businessCategoryName) console.log(`   categoria IG: ${profile.businessCategoryName}`);
    if (bio) console.log(`   bio: ${bio}${profile.biography.length > 70 ? '…' : ''}`);
  }

  console.log(`\n✅ Dados salvos em ${OUTPUT_FILE}`);
}

main().catch((error) => {
  console.error('❌ Erro:', error.message);
  process.exit(1);
});
