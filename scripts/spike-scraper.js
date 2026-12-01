/**
 * Spike / POC para validar coleta (scraping) de Posts públicos do Instagram via Apify.
 *
 * Uso:
 *   npm run spike:scraper
 *   APIFY_TOKEN="..." npm run spike:scraper
 *
 * Saída:
 *   scripts/.spike-output/result.json
 *   scripts/.spike-output/images/*.jpg
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROFILES_FILE = path.join(__dirname, 'instagram-profiles.json');
const OUTPUT_DIR = path.join(__dirname, '.spike-output');
const IMAGES_DIR = path.join(OUTPUT_DIR, 'images');
const RESULT_FILE = path.join(OUTPUT_DIR, 'result.json');
const ENV_FILE = path.join(__dirname, '..', '.env');

/**
 * Carrega variáveis de um arquivo .env local sem sobrescrever env já definidas.
 */
function loadLocalEnv() {
  if (!fs.existsSync(ENV_FILE)) return;
  const lines = fs.readFileSync(ENV_FILE, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

function loadProfiles() {
  if (!fs.existsSync(PROFILES_FILE)) {
    throw new Error(`Arquivo de perfis não encontrado: ${PROFILES_FILE}`);
  }
  const data = JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf-8'));
  return (data.profiles || []).filter((p) => p.enabled !== false);
}

/**
 * Extrai o username a partir da inputUrl do Apify.
 * "https://www.instagram.com/maikaimaceio" → "maikaimaceio"
 */
function usernameFromInputUrl(inputUrl = '') {
  return inputUrl.replace(/\/$/, '').split('/').pop() || '';
}

/**
 * Baixa uma imagem de uma URL CDN do Instagram e salva localmente.
 */
async function downloadImage(url, destPath) {
  if (!url) return null;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(destPath, buffer);
    return destPath;
  } catch (err) {
    return null;
  }
}

/**
 * Coleta posts via Apify com uma única chamada em lote para todos os perfis.
 */
async function scrapeWithApify(profiles) {
  const token = process.env.APIFY_TOKEN;
  if (!token) throw new Error('APIFY_TOKEN não definido.');

  const actorId = process.env.APIFY_ACTOR_ID || 'shu8hvrXbJbY3Eb9W'; // apify/instagram-scraper
  const postsNewerThan = process.env.APIFY_POSTS_NEWER_THAN || '2 days';
  const maxPerProfile = Math.max(...profiles.map((p) => p.maxPosts || 5));

  // Uma única chamada com todos os perfis
  const directUrls = profiles.map((p) => `https://www.instagram.com/${p.username}`);
  console.log(`\n☁️ [Apify] Chamada em lote: ${directUrls.length} perfis, últimos ${postsNewerThan}...`);

  const res = await fetch(
    `https://api.apify.com/v2/acts/${actorId}/run-sync-get-dataset-items?token=${token}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        directUrls,
        resultsType: 'posts',
        resultsLimit: maxPerProfile,
        onlyPostsNewerThan: postsNewerThan,
        searchType: 'hashtag',
        searchLimit: 10,
      }),
    }
  );

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Apify HTTP ${res.status}: ${body.slice(0, 300)}`);
  }

  const allItems = await res.json();
  console.log(`  ↳ ${allItems.length} posts recebidos da Apify`);

  // Montar mapa profileByUsername para enriquecer os dados
  const profileByUsername = Object.fromEntries(profiles.map((p) => [p.username, p]));

  // Agrupar por perfil via inputUrl
  const groupedByUsername = {};
  for (const profile of profiles) {
    groupedByUsername[profile.username] = { profile, posts: [], warnings: [] };
  }

  for (const item of allItems) {
    // Validar item — ignorar entradas sem id real
    if (!item.id || !item.shortCode) {
      const username = usernameFromInputUrl(item.inputUrl);
      if (groupedByUsername[username]) {
        groupedByUsername[username].warnings.push(
          `Item sem id/shortCode ignorado: ${JSON.stringify(item).slice(0, 150)}`
        );
      }
      continue;
    }

    // Determinar o perfil monitorado via inputUrl (correto para collabs)
    const username = usernameFromInputUrl(item.inputUrl);
    const bucket = groupedByUsername[username] || groupedByUsername[item.ownerUsername];
    if (!bucket) continue;

    // Respeitar limite máximo por perfil
    const maxPosts = bucket.profile.maxPosts || 5;
    if (bucket.posts.length >= maxPosts) continue;

    // Imagens de slides de carrossel (Sidecar)
    const childImages = item.type === 'Sidecar'
      ? (item.childPosts || []).map((c) => c.displayUrl).filter(Boolean).slice(0, 3)
      : [];

    bucket.posts.push({
      id: String(item.id),
      shortCode: item.shortCode,
      type: 'post',
      username,                                       // perfil monitorado (via inputUrl)
      ownerUsername: item.ownerUsername || username,  // autor real (pode ser collab)
      ownerFullName: item.ownerFullName || '',
      caption: item.caption || '',
      imageUrl: item.displayUrl || '',               // campo correto (não item.images[])
      childImages,                                   // slides adicionais de carrosséis
      permalink: item.url || `https://www.instagram.com/p/${item.shortCode}/`,
      timestamp: item.timestamp || null,
      mediaType: item.type,                          // "Image" | "Sidecar" | "Video"
      locationName: item.locationName || '',
      hashtags: item.hashtags || [],
      mentions: item.mentions || [],
    });
  }

  return Object.values(groupedByUsername);
}

async function main() {
  loadLocalEnv();
  fs.mkdirSync(IMAGES_DIR, { recursive: true });

  const profiles = loadProfiles();
  if (profiles.length === 0) {
    console.log('⚠️ Nenhum perfil ativo em instagram-profiles.json.');
    return;
  }

  if (!process.env.APIFY_TOKEN) {
    console.error('❌ APIFY_TOKEN não definido. Configure no .env ou como variável de ambiente.');
    process.exit(1);
  }

  console.log(`🚀 Iniciando Spike do Scraper (provider: apify, perfis: ${profiles.length})`);
  const startedAt = Date.now();

  const profileResults = await scrapeWithApify(profiles);

  // Baixar imagens para validar acessibilidade e resolução
  let downloadedCount = 0;
  let downloadErrors = 0;

  for (const { posts, warnings } of profileResults) {
    for (const item of posts) {
      // Imagem principal
      if (item.imageUrl) {
        const ext = item.imageUrl.includes('.webp') ? 'webp' : 'jpg';
        const filename = `${item.username}-${item.type}-${item.id}.${ext}`;
        const dest = path.join(IMAGES_DIR, filename);
        const result = await downloadImage(item.imageUrl, dest);
        if (result) {
          item.localImagePath = `scripts/.spike-output/images/${filename}`;
          downloadedCount++;
          console.log(`  📥 ${filename} (${item.mediaType})`);
        } else {
          item.downloadError = 'Falha ao baixar imagem principal';
          downloadErrors++;
        }
      }

      // Slides de carrossel
      for (let i = 0; i < item.childImages.length; i++) {
        const slideUrl = item.childImages[i];
        const ext = slideUrl.includes('.webp') ? 'webp' : 'jpg';
        const filename = `${item.username}-${item.id}-slide${i + 1}.${ext}`;
        const dest = path.join(IMAGES_DIR, filename);
        await downloadImage(slideUrl, dest);
      }
    }
  }

  const summary = {
    provider: 'apify',
    executedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    profilesChecked: profileResults.length,
    totalPosts: profileResults.reduce((acc, r) => acc + r.posts.length, 0),
    imagesDownloaded: downloadedCount,
    imageDownloadErrors: downloadErrors,
    results: profileResults.map(({ profile, posts, warnings }) => ({
      username: profile.username,
      posts,
      warnings,
    })),
  };

  fs.writeFileSync(RESULT_FILE, JSON.stringify(summary, null, 2), 'utf-8');

  console.log('\n📊 Resumo da Validação:');
  console.log(`   - Duração: ${(summary.durationMs / 1000).toFixed(1)}s`);
  console.log(`   - Posts coletados: ${summary.totalPosts}`);
  console.log(`   - Imagens baixadas: ${summary.imagesDownloaded} (erros: ${summary.imageDownloadErrors})`);
  for (const r of summary.results) {
    const w = r.warnings.length ? ` | Avisos: ${r.warnings.join(' ; ')}` : '';
    console.log(`   - @${r.username}: ${r.posts.length} posts${w}`);
  }
  console.log(`   - Resultado completo: ${RESULT_FILE}`);
}

main().catch((err) => {
  console.error('❌ Erro fatal no spike:', err.message);
  process.exit(1);
});
