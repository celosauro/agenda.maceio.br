/**
 * Pipeline de eventos do Instagram.
 *
 * Fluxo:
 *   Apify (posts) -> parser heurístico -> Gemini (fallback) -> normalização
 *   -> dedupe -> prune -> src/data/instagram-events.json
 *
 * Uso:
 *   npm run fetch:instagram
 *   npm run fetch:instagram -- --limit 1 --dry-run
 *   npm run fetch:instagram -- --profile maikaimaceio --force
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { loadLocalEnv, PROJECT_ROOT } from './lib/env.js';
import { runActor } from './lib/apify-client.js';
import { parseCaption } from './lib/caption-parser.js';
import { extractEventsWithGemini } from './lib/event-extractor.js';
import {
  dedupeEvents,
  imageFilename,
  loadJson,
  normalizeEvent,
  pruneEvents,
  removeOrphanImages,
  saveJson,
} from './lib/normalize.js';
import { normalizeUsername } from './lib/profile-sync.js';
import {
  resolveCollectionWindow,
  resolveMaxPosts,
  resolveMaxPostsPerProfile,
} from './lib/collection-window.js';

const PROFILES_FILE = path.join(PROJECT_ROOT, 'scripts', 'instagram-profiles.json');
const OUTPUT_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'instagram-events.json');
const CACHE_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'instagram-cache.json');
const IMAGES_DIR = path.join(PROJECT_ROOT, 'public', 'images', 'instagram');

const DEFAULT_ACTOR_ID = 'shu8hvrXbJbY3Eb9W';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36';

function parseArgs(argv) {
  const args = {
    limit: null,
    dryRun: false,
    force: false,
    profile: null,
    profileNames: null,
    post: null,
    since: null,
    chunkOut: null,
    imagesOut: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--force') args.force = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--limit') args.limit = Number(argv[++i]);
    else if (arg.startsWith('--limit=')) args.limit = Number(arg.split('=')[1]);
    else if (arg === '--profile') args.profile = argv[++i];
    else if (arg.startsWith('--profile=')) args.profile = arg.split('=')[1];
    else if (arg === '--profiles') args.profileNames = parseUsernameList(argv[++i]);
    else if (arg.startsWith('--profiles=')) args.profileNames = parseUsernameList(arg.split('=')[1]);
    else if (arg === '--post') args.post = argv[++i];
    else if (arg.startsWith('--post=')) args.post = arg.split('=')[1];
    else if (arg === '--since') args.since = argv[++i];
    else if (arg.startsWith('--since=')) args.since = arg.split('=')[1];
    else if (arg === '--chunk-out') args.chunkOut = argv[++i];
    else if (arg.startsWith('--chunk-out=')) args.chunkOut = arg.split('=')[1];
    else if (arg === '--images-out') args.imagesOut = argv[++i];
    else if (arg.startsWith('--images-out=')) args.imagesOut = arg.split('=')[1];
  }

  if (args.limit !== null && (!Number.isFinite(args.limit) || args.limit < 1)) {
    throw new Error('--limit precisa ser um número maior que zero.');
  }

  return args;
}

function parseUsernameList(value = '') {
  return String(value)
    .split(',')
    .map((username) => normalizeUsername(username))
    .filter(Boolean);
}

function printHelp() {
  console.log(`Uso: npm run fetch:instagram -- [opções]

Opções:
  --limit N          Máximo de posts por perfil (sobrepõe maxPosts)
  --profile USER     Processa apenas um perfil
  --profiles a,b,c   Processa apenas os perfis informados (lote da matrix)
  --post URL         Processa um post/reel avulso (backfill)
  --since JANELA     Força a janela de coleta (ex.: "7 hours", "2 days", 2026-12-01)
  --chunk-out DIR    Modo parcial: grava eventos/cache do lote em DIR
  --images-out DIR   Salva imagens em DIR (padrão: public/images/instagram)
  --dry-run          Não grava JSON, cache nem imagens
  --force            Ignora o cache e reprocessa todos os posts
  -h, --help         Mostra esta ajuda`);
}

function loadProfiles() {
  if (!fs.existsSync(PROFILES_FILE)) {
    throw new Error(`Arquivo de perfis não encontrado: ${PROFILES_FILE}`);
  }

  const data = JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf-8'));
  return (data.profiles || []).filter((profile) => profile.enabled !== false);
}

function usernameFromInputUrl(inputUrl = '') {
  // URLs de perfil: instagram.com/usuario/
  // URLs de post: instagram.com/usuario/p/CODIGO/ ou instagram.com/p/CODIGO/
  const match = String(inputUrl).match(/instagram\.com\/([^/]+)\/(?:p|reel|reels)\//i);
  if (match) return match[1];

  return inputUrl.replace(/\/$/, '').split('/').pop() || '';
}

function mimeFromFilename(filename) {
  const ext = filename.split('.').pop()?.toLowerCase();
  const map = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
  };
  return map[ext] || 'image/jpeg';
}

function imageUrlFor(item) {
  return (
    item.displayUrl ||
    item.images?.[0] ||
    item.childPosts?.[0]?.displayUrl ||
    item.thumbnailUrl ||
    null
  );
}

async function getImage(item, profile, { save, imagesDir = IMAGES_DIR }) {
  const url = imageUrlFor(item);
  if (!url) return null;

  const filename = imageFilename({
    timestamp: item.timestamp,
    username: profile.username,
    mediaId: item.id || item.shortCode,
    url,
  });

  const dest = path.join(imagesDir, filename);
  const sharedDest = path.join(IMAGES_DIR, filename);

  try {
    // Reaproveita imagens já baixadas: primeiro no diretório do lote, depois
    // no diretório versionado (comum entre execuções).
    let existingFile = null;
    if (fs.existsSync(dest)) existingFile = dest;
    else if (fs.existsSync(sharedDest)) existingFile = sharedDest;

    if (existingFile) {
      const buffer = fs.readFileSync(existingFile);
      return {
        buffer,
        mimeType: mimeFromFilename(filename),
        localPath: `/images/instagram/${filename}`,
        filename,
      };
    }

    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const buffer = Buffer.from(await res.arrayBuffer());
    const contentType = (res.headers.get('content-type') || mimeFromFilename(filename)).split(';')[0];

    if (save) {
      fs.mkdirSync(imagesDir, { recursive: true });
      fs.writeFileSync(dest, buffer);
    }

    return {
      buffer,
      mimeType: contentType,
      localPath: save ? `/images/instagram/${filename}` : null,
      filename,
    };
  } catch (error) {
    console.warn(`  ⚠️ Falha ao baixar imagem de @${profile.username}: ${error.message}`);
    return null;
  }
}

function groupItemsByProfile(items, profiles, args, maxPostsByUsername = new Map()) {
  const grouped = Object.fromEntries(
    profiles.map((profile) => [
      profile.username,
      {
        profile,
        posts: [],
        maxPosts: maxPostsByUsername.get(profile.username) ?? resolveMaxPosts(profile),
      },
    ]),
  );

  for (const item of items) {
    if (!item?.id || !item?.shortCode) continue;

    const username = usernameFromInputUrl(item.inputUrl) || item.ownerUsername;
    let bucket = grouped[username] || grouped[item.ownerUsername];

    // Backfill de post avulso de um perfil que ainda não está na config.
    if (!bucket && args.post && item.ownerUsername) {
      bucket = {
        profile: {
          username: item.ownerUsername,
          category: 'SHOW',
          name: item.ownerFullName || item.ownerUsername,
          defaultLocation: item.ownerFullName || item.ownerUsername,
          defaultAddress: 'Maceió - AL',
          enabled: true,
          maxPosts: 1,
        },
        posts: [],
        maxPosts: 1,
      };
      grouped[item.ownerUsername] = bucket;
    }

    if (!bucket) continue;
    if (bucket.posts.length >= bucket.maxPosts) continue;

    bucket.posts.push(item);
  }

  return Object.values(grouped);
}

async function processPost({ item, profile, args, geminiKey, geminiModel, imagesDir }) {
  const heuristic = parseCaption(item, profile);
  const needsGemini = heuristic.needsGemini && Boolean(geminiKey);

  // A imagem é necessária para o Gemini e/ou para salvar a thumbnail local.
  const shouldFetchImage = !args.dryRun || needsGemini;
  const image = shouldFetchImage
    ? await getImage(item, profile, { save: !args.dryRun, imagesDir })
    : null;

  let rawEvents = [];
  let method = 'heuristic';
  let reason = null;

  if (heuristic.events.length > 0) {
    rawEvents = heuristic.events;
    method = 'heuristic';
  } else if (heuristic.needsGemini) {
    if (!geminiKey) {
      return {
        events: [],
        method: 'pending-gemini',
        reason: heuristic.reason,
        usage: null,
      };
    }

    const gemini = await extractEventsWithGemini({
      apiKey: geminiKey,
      model: geminiModel,
      caption: item.caption || '',
      timestamp: item.timestamp,
      profile,
      postDate: heuristic.post?.date,
      image: image ? { mimeType: image.mimeType, data: image.buffer.toString('base64') } : null,
    });

    if (gemini.error) {
      return {
        events: [],
        method: 'error',
        reason: gemini.error,
        usage: null,
      };
    }

    if (gemini.events.length > 0) {
      rawEvents = gemini.events;
      method = 'gemini';
    } else {
      method = 'skipped';
      reason = gemini.reason || 'no-events';
    }

    return {
      events: rawEvents.map((raw, index) =>
        normalizeEvent(
          { ...raw, thumbnail: image?.localPath || '' },
          { item, profile, extraction: method, index },
        ),
      ),
      method,
      reason,
      usage: gemini.usage || null,
    };
  } else {
    return {
      events: [],
      method: 'skipped',
      reason: heuristic.reason || 'no-event-signal',
      usage: null,
    };
  }

  return {
    events: rawEvents.map((raw, index) =>
      normalizeEvent(
        { ...raw, thumbnail: image?.localPath || raw.thumbnail || '' },
        { item, profile, extraction: 'heuristic', index },
      ),
    ),
    method,
    reason,
    usage: null,
  };
}

/**
 * Executa o pipeline de posts. Pode ser chamado pelo CLI ou pelo sync.
 */
export async function runPipeline(options = {}) {
  loadLocalEnv();

  const args = {
    limit: options.limit ?? null,
    dryRun: Boolean(options.dryRun),
    force: Boolean(options.force),
    profile: options.profile ?? null,
    profileNames: options.profileNames ?? null,
    post: options.post ?? null,
    since: options.since ?? null,
    chunkOut: options.chunkOut ?? null,
    imagesOut: options.imagesOut ?? null,
    help: false,
  };

  if (args.limit !== null && (!Number.isFinite(args.limit) || args.limit < 1)) {
    throw new Error('--limit precisa ser um número maior que zero.');
  }

  const apifyToken = process.env.APIFY_TOKEN;
  const actorId = process.env.APIFY_ACTOR_ID || DEFAULT_ACTOR_ID;
  const geminiKey = process.env.GEMINI_API_KEY;
  const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

  if (!apifyToken) {
    throw new Error('APIFY_TOKEN não definido. Configure no .env ou como variável de ambiente.');
  }

  let profiles = Array.isArray(options.profiles) ? options.profiles : loadProfiles();
  profiles = profiles.filter((profile) => profile.enabled !== false);

  if (args.profileNames && args.profileNames.length > 0) {
    const wanted = new Set(args.profileNames.map((username) => normalizeUsername(username)));

    profiles = profiles.filter((profile) => wanted.has(normalizeUsername(profile.username)));

    const found = new Set(profiles.map((profile) => normalizeUsername(profile.username)));
    const missing = [...wanted].filter((username) => !found.has(username));

    if (missing.length > 0) {
      console.warn(`⚠️ Perfis não encontrados/desativados: ${missing.map((u) => `@${u}`).join(', ')}`);
    }
  }

  if (args.profile) {
    profiles = profiles.filter((profile) => profile.username === args.profile);
  }

  const chunkMode = Boolean(args.chunkOut);
  const imagesDir = args.imagesOut
    ? path.resolve(args.imagesOut)
    : chunkMode
      ? path.join(path.resolve(args.chunkOut), 'images')
      : IMAGES_DIR;

  if (!args.post && profiles.length === 0) {
    console.log('⚠️ Nenhum perfil ativo para processar.');
    return { profiles: 0, activeEvents: 0, dryRun: args.dryRun };
  }

  const postsNewerThan = args.post
    ? null
    : resolveCollectionWindow({
        since: args.since,
        envValue: process.env.APIFY_POSTS_NEWER_THAN,
      });
  const maxPostsCap = resolveMaxPostsPerProfile(process.env.MAX_POSTS_PER_PROFILE);
  const maxPostsByUsername = new Map(
    profiles.map((profile) => [
      profile.username,
      resolveMaxPosts(profile, { limit: args.limit, globalMax: maxPostsCap }),
    ]),
  );

  console.log(
    args.post
      ? '🚀 Instagram pipeline (apify) — post avulso'
      : `🚀 Instagram pipeline (apify) — ${profiles.length} perfil(is)`,
  );
  console.log(`   Modo: ${args.dryRun ? 'dry-run' : 'gravação'}${args.force ? ' | force' : ''}${chunkMode ? ' | chunk' : ''}`);
  console.log(`   Gemini: ${geminiKey ? geminiModel : 'desativado (sem GEMINI_API_KEY)'}`);
  if (!args.post) {
    console.log(`   Janela: ${postsNewerThan} | limite por perfil: ${args.limit ?? maxPostsCap}`);
  }
  if (chunkMode) console.log(`   Saída parcial: ${path.resolve(args.chunkOut)}`);

  const input = args.post
    ? {
        directUrls: [args.post],
        resultsType: 'posts',
        resultsLimit: 1,
      }
    : {
        directUrls: profiles.map((profile) => `https://www.instagram.com/${profile.username}`),
        resultsType: 'posts',
        resultsLimit: Math.max(1, ...maxPostsByUsername.values()),
        onlyPostsNewerThan: postsNewerThan,
      };

  console.log(
    args.post
      ? `\n☁️ Apify: post ${args.post}...`
      : `\n☁️ Apify: ${input.directUrls.length} perfil(is), janela ${postsNewerThan}...`,
  );
  const items = await runActor({ token: apifyToken, actorId, input });
  console.log(`   ↳ ${items.length} itens recebidos`);

  const buckets = groupItemsByProfile(items, profiles, args, maxPostsByUsername);

  const cache = args.dryRun ? {} : loadJson(CACHE_FILE, {});
  const existingEvents = args.dryRun || chunkMode ? [] : loadJson(OUTPUT_FILE, []);
  const cacheUpdates = {};

  const newEvents = [];
  const summary = {
    posts: 0,
    cached: 0,
    heuristic: 0,
    gemini: 0,
    skipped: 0,
    pendingGemini: 0,
    errors: 0,
    geminiInputTokens: 0,
    geminiOutputTokens: 0,
  };

  for (const bucket of buckets) {
    const { profile, posts } = bucket;
    console.log(`\n📱 @${profile.username}: ${posts.length} post(s)`);

    for (const item of posts) {
      summary.posts += 1;

      const cacheEntry = cache[item.id];
      const ignoreCache = args.force || args.dryRun;
      const retryPending =
        cacheEntry?.method === 'pending-gemini' && Boolean(geminiKey) && !args.force;

      if (!ignoreCache && cacheEntry && !retryPending) {
        summary.cached += 1;
        console.log(`  ⏭️  ${item.id} (cache: ${cacheEntry.method})`);
        continue;
      }

      try {
        const result = await processPost({
          item,
          profile,
          args,
          geminiKey,
          geminiModel,
          imagesDir,
        });

        if (result.usage) {
          summary.geminiInputTokens += result.usage.promptTokenCount || 0;
          summary.geminiOutputTokens += result.usage.candidatesTokenCount || 0;
        }

        if (result.method === 'heuristic') summary.heuristic += 1;
        else if (result.method === 'gemini') summary.gemini += 1;
        else if (result.method === 'pending-gemini') summary.pendingGemini += 1;
        else if (result.method === 'error') summary.errors += 1;
        else summary.skipped += 1;

        if (result.events.length > 0) {
          newEvents.push(...result.events);
          console.log(
            `  ✅ ${item.id} [${result.method}] → ${result.events.length} evento(s): ${result.events
              .map((event) => event.title)
              .join(' | ')}`,
          );
        } else {
          console.log(`  • ${item.id} [${result.method}]${result.reason ? ` — ${result.reason}` : ''}`);
        }

        if (!args.dryRun && result.method !== 'error') {
          const entry = {
            processedAt: new Date().toISOString(),
            method: result.method,
            reason: result.reason || null,
            eventIds: result.events.map((event) => event.id),
          };

          cache[item.id] = entry;
          cacheUpdates[item.id] = entry;
        }
      } catch (error) {
        summary.errors += 1;
        console.error(`  ❌ ${item.id}: ${error.message}`);
      }
    }
  }

  const merged = dedupeEvents(pruneEvents([...existingEvents, ...newEvents], 365)).sort((a, b) =>
    String(a.date).localeCompare(String(b.date)),
  );

  let removedImages = 0;

  if (!args.dryRun) {
    if (chunkMode) {
      const chunkDir = path.resolve(args.chunkOut);
      saveJson(path.join(chunkDir, 'events.json'), merged);
      saveJson(path.join(chunkDir, 'cache.json'), cacheUpdates);
    } else {
      saveJson(OUTPUT_FILE, merged);
      saveJson(CACHE_FILE, cache);
      removedImages = removeOrphanImages(IMAGES_DIR, merged);
    }
  }

  console.log('\n📊 Resumo');
  console.log(`   Posts processados: ${summary.posts}`);
  console.log(`   Cache: ${summary.cached}`);
  console.log(`   Heurístico: ${summary.heuristic}`);
  console.log(`   Gemini: ${summary.gemini}`);
  console.log(`   Skipped: ${summary.skipped}`);
  console.log(`   Pendentes de Gemini: ${summary.pendingGemini}`);
  console.log(`   Erros: ${summary.errors}`);
  console.log(`   Eventos ativos: ${merged.length}`);
  console.log(`   Imagens órfãs removidas: ${removedImages}`);

  if (summary.geminiInputTokens || summary.geminiOutputTokens) {
    console.log(
      `   Gemini tokens: ${summary.geminiInputTokens} entrada / ${summary.geminiOutputTokens} saída`,
    );
  }

  if (args.dryRun) {
    console.log('\n🧪 Dry-run: nenhum arquivo foi gravado.');
    if (merged.length > 0) {
      console.log(JSON.stringify(merged.slice(0, 3), null, 2));
    }
  } else if (chunkMode) {
    console.log(`\n✅ Lote salvo em ${path.resolve(args.chunkOut)}`);
    console.log(`   Eventos do lote: ${merged.length} | Cache atualizado: ${Object.keys(cacheUpdates).length}`);
  } else {
    console.log(`\n✅ Eventos salvos em ${OUTPUT_FILE}`);
    console.log(`✅ Cache salvo em ${CACHE_FILE}`);
  }

  return {
    ...summary,
    activeEvents: merged.length,
    removedImages,
    dryRun: args.dryRun,
  };
}

function isMainModule() {
  return Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

if (isMainModule()) {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
  } else {
    runPipeline(args).catch((error) => {
      console.error('❌ Erro fatal:', error.message);
      process.exit(1);
    });
  }
}
