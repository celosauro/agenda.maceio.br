/**
 * PoC: coleta de posts do Instagram SEM Apify (provider builtin).
 *
 * Fluxo (espelha o pipeline de produção, mas 100% isolado):
 *   web_profile_info (sessão dedicada) -> mapper -> filtro de janela local
 *   -> parser heurístico -> classificação -> Gemini (opcional, --with-gemini)
 *   -> normalização -> dedupe -> sandbox scripts/.poc-output/
 *
 * NUNCA escreve em src/data/instagram-events.json, instagram-cache.json nem
 * public/images/instagram/. O fluxo atual (Apify + workflows) fica intocado.
 *
 * Uso:
 *   node scripts/fetch-instagram-builtin.js --profiles maikaimaceio,teatrodeodoro --limit 3
 *   node scripts/fetch-instagram-builtin.js --with-gemini
 *   node scripts/fetch-instagram-builtin.js --dry-run
 *   node scripts/fetch-instagram-builtin.js --details maikaimaceio   # valida mapper de perfis
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { loadLocalEnv, PROJECT_ROOT } from './lib/env.js';
import { checkSession, fetchProfiles, isSessionError } from './lib/instagram-web-client.js';
import { mapUserToPostItems, mapUserToProfileDetails } from './lib/instagram-web-mapper.js';
import { filterItemsByWindow, windowToCutoffDate } from './lib/collection-cutoff.js';
import { parseCaption } from './lib/caption-parser.js';
import { classifyPost } from './lib/classification.js';
import { extractEventsWithGemini } from './lib/event-extractor.js';
import { collectMediaSlides } from './lib/instagram-media.js';
import { markWeekendHighlights } from './lib/highlights.mjs';
import { filterLocalEvents } from './lib/local-events.mjs';
import {
  dedupeEvents,
  imageFilename,
  loadJson,
  normalizeEvent,
  pruneEvents,
  saveJson,
} from './lib/normalize.js';
import { normalizeUsername } from './lib/profile-sync.js';
import {
  resolveCollectionWindow,
  resolveMaxPosts,
  resolveMaxPostsPerProfile,
} from './lib/collection-window.js';

const PROFILES_FILE = path.join(PROJECT_ROOT, 'scripts', 'instagram-profiles.json');
const PROD_IMAGES_DIR = path.join(PROJECT_ROOT, 'public', 'images', 'instagram');

// Sandbox da PoC: tudo que este script grava mora aqui (gitignored).
export const POC_OUTPUT_DIR = path.join(PROJECT_ROOT, 'scripts', '.poc-output');

const IMAGE_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36';

function parseArgs(argv) {
  const args = {
    limit: null,
    dryRun: false,
    withGemini: false,
    useCache: false,
    profileNames: null,
    details: null,
    since: null,
    out: null,
    delayMin: null,
    delayMax: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--with-gemini') args.withGemini = true;
    else if (arg === '--use-cache') args.useCache = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--limit') args.limit = Number(argv[++i]);
    else if (arg.startsWith('--limit=')) args.limit = Number(arg.split('=')[1]);
    else if (arg === '--profiles') args.profileNames = parseUsernameList(argv[++i]);
    else if (arg.startsWith('--profiles=')) args.profileNames = parseUsernameList(arg.split('=')[1]);
    else if (arg === '--details') args.details = parseUsernameList(argv[++i]);
    else if (arg.startsWith('--details=')) args.details = parseUsernameList(arg.split('=')[1]);
    else if (arg === '--since') args.since = argv[++i];
    else if (arg.startsWith('--since=')) args.since = argv[++i];
    else if (arg === '--out') args.out = argv[++i];
    else if (arg.startsWith('--out=')) args.out = arg.split('=')[1];
    else if (arg === '--delay-min') args.delayMin = Number(argv[++i]);
    else if (arg.startsWith('--delay-min=')) args.delayMin = Number(arg.split('=')[1]);
    else if (arg === '--delay-max') args.delayMax = Number(argv[++i]);
    else if (arg.startsWith('--delay-max=')) args.delayMax = Number(arg.split('=')[1]);
    else throw new Error(`Argumento desconhecido: ${arg}`);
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
  console.log(`Uso: node scripts/fetch-instagram-builtin.js [opções]

PoC do coletor builtin (sem Apify). Saída isolada em scripts/.poc-output/.

Opções:
  --profiles a,b,c   Processa apenas os perfis informados (padrão: todos ativos)
  --limit N          Máximo de posts por perfil (sobrepõe maxPosts)
  --since JANELA     Janela de coleta (ex.: "7 hours", "2 days", 2026-12-01)
  --with-gemini      Liga o Gemini para carrosséis/programações e fallback
  --use-cache        Reaproveita o cache do sandbox (pula posts já processados)
  --details a,b      Só busca detalhes de perfis (valida o mapper do sync)
  --out DIR          Diretório de saída (padrão: scripts/.poc-output)
  --delay-min MS     Pausa mínima entre perfis (padrão: 5000)
  --delay-max MS     Pausa máxima entre perfis (padrão: 15000)
  --dry-run          Não grava nada no sandbox
  -h, --help         Mostra esta ajuda

Requisitos: INSTAGRAM_SESSION_ID no .env (conta dedicada).
Guia: docs/INSTAGRAM_BUILTIN_POC.md`);
}

function loadProfiles() {
  if (!fs.existsSync(PROFILES_FILE)) {
    throw new Error(`Arquivo de perfis não encontrado: ${PROFILES_FILE}`);
  }

  const data = JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf-8'));
  return (data.profiles || []).filter((profile) => profile.enabled !== false);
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

/**
 * Carrega um slide para memória. Reaproveita arquivos já baixados (primeiro no
 * sandbox, depois no diretório de produção — somente LEITURA). Novos downloads
 * são gravados exclusivamente no sandbox pelo chamador.
 */
async function loadImage(item, profile, { slide = null, imagesDir }) {
  const url = slide?.url || imageUrlFor(item);
  if (!url) return null;

  const index = Number.isInteger(slide?.index) && slide.index > 0 ? slide.index : 1;
  const filename = imageFilename({
    timestamp: item.timestamp,
    username: profile.username,
    mediaId: item.id || item.shortCode,
    url,
    index,
  });

  const dest = path.join(imagesDir, filename);
  const sharedDest = path.join(PROD_IMAGES_DIR, filename);

  try {
    let existingFile = null;
    if (fs.existsSync(dest)) existingFile = dest;
    else if (fs.existsSync(sharedDest)) existingFile = sharedDest;

    if (existingFile) {
      return {
        buffer: fs.readFileSync(existingFile),
        mimeType: mimeFromFilename(filename),
        localPath: `/images/instagram/${filename}`,
        filename,
        index,
        url,
      };
    }

    const res = await fetch(url, {
      headers: { 'User-Agent': IMAGE_USER_AGENT },
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const buffer = Buffer.from(await res.arrayBuffer());
    const contentType = (res.headers.get('content-type') || mimeFromFilename(filename)).split(';')[0];

    return {
      buffer,
      mimeType: contentType,
      localPath: `/images/instagram/${filename}`,
      filename,
      index,
      url,
    };
  } catch (error) {
    console.warn(
      `  ⚠️ Falha ao baixar slide ${index} de @${profile.username}: ${error.message}`,
    );
    return null;
  }
}

function saveImage(image, imagesDir) {
  if (!image?.buffer || !image?.filename) return;

  const dest = path.join(imagesDir, image.filename);
  if (fs.existsSync(dest)) return;

  fs.mkdirSync(imagesDir, { recursive: true });
  fs.writeFileSync(dest, image.buffer);
}

function pickSlideIndex(value, slideCount) {
  const number = Number(value);
  if (Number.isInteger(number) && number >= 1 && number <= slideCount) return number;
  return 1;
}

/**
 * Processa um post espelhando o processPost do pipeline de produção:
 * heurístico primeiro; carrosséis/programações culturais e fallback vão ao
 * Gemini (somente com --with-gemini e GEMINI_API_KEY).
 */
async function processPost({
  item,
  profile,
  args,
  geminiKey,
  geminiModel,
  geminiCarouselModel,
  imagesDir,
}) {
  const heuristic = parseCaption(item, profile);
  const slides = collectMediaSlides(item);
  const slideCount = slides.length;
  const classification = classifyPost({ profile, item, heuristic, slideCount });
  const wantsGemini = classification.method === 'gemini';
  const useGemini = wantsGemini && args.withGemini;

  const wantedSlides = useGemini ? slides : slides.slice(0, 1);
  const shouldLoadImages = !args.dryRun || useGemini;
  const loadedImages = [];

  if (shouldLoadImages) {
    for (const slide of wantedSlides) {
      const image = await loadImage(item, profile, { slide, imagesDir });
      if (image) loadedImages.push(image);
    }
  }

  if (!useGemini) {
    if (classification.method === 'skip') {
      return {
        events: [],
        method: 'skipped',
        reason: classification.reason,
        classification: classification.classification,
        slideCount,
        usage: null,
      };
    }

    if (wantsGemini) {
      // Gemini desligado na PoC: registra como pendente, sem custo.
      return {
        events: [],
        method: 'pending-gemini',
        reason: classification.reason,
        classification: classification.classification,
        slideCount,
        usage: null,
      };
    }

    const primary = loadedImages[0] || null;
    if (primary && !args.dryRun) saveImage(primary, imagesDir);

    return {
      events: heuristic.events.map((raw, index) =>
        normalizeEvent(
          { ...raw, thumbnail: primary?.localPath || '' },
          { item, profile, extraction: 'heuristic', index },
        ),
      ),
      method: 'heuristic',
      reason: null,
      classification: classification.classification,
      slideCount,
      usage: null,
    };
  }

  if (!geminiKey) {
    return {
      events: [],
      method: 'pending-gemini',
      reason: classification.reason,
      classification: classification.classification,
      slideCount,
      usage: null,
    };
  }

  const gemini = await extractEventsWithGemini({
    apiKey: geminiKey,
    model:
      classification.classification === 'cultural-program'
        ? geminiCarouselModel
        : geminiModel,
    caption: item.caption || '',
    timestamp: item.timestamp,
    profile,
    postDate: heuristic.post?.date,
    images: loadedImages.map((image) => ({
      mimeType: image.mimeType,
      data: image.buffer.toString('base64'),
      slideIndex: image.index,
    })),
  });

  if (gemini.error) {
    return {
      events: [],
      method: 'error',
      reason: gemini.error,
      classification: classification.classification,
      slideCount,
      usage: null,
    };
  }

  const usage = gemini.usage || null;

  if (gemini.events.length === 0) {
    return {
      events: [],
      method: classification.classification === 'cultural-program' ? 'needs-review' : 'skipped',
      reason: gemini.reason || classification.reason || 'no-events',
      classification: classification.classification,
      slideCount,
      usage,
    };
  }

  const usedImages = new Map();

  const events = gemini.events.map((raw, index) => {
    const slideIndex = pickSlideIndex(raw.slideIndex, slideCount);
    const image = loadedImages[slideIndex - 1] || loadedImages[0] || null;
    if (image) usedImages.set(image.filename, image);

    return normalizeEvent(
      { ...raw, slideIndex, thumbnail: image?.localPath || '' },
      { item, profile, extraction: 'gemini', index },
    );
  });

  if (!args.dryRun) {
    for (const image of usedImages.values()) saveImage(image, imagesDir);
  }

  return {
    events,
    method: 'gemini',
    reason: null,
    classification: classification.classification,
    slideCount,
    usage,
  };
}

/**
 * Modo --details: valida o mapper de perfis contra o formato do sync.
 * Grava apenas no sandbox.
 */
async function runDetailsMode(args, { sessionId, outDir }) {
  const usernames = args.details;
  console.log(`🔎 PoC builtin — detalhes de ${usernames.length} perfil(is)...`);

  const { usersByUsername, errors } = await fetchProfiles(usernames, {
    sessionId,
    delayRangeMs: delayRange(args),
  });

  const details = {};
  for (const [username, user] of Object.entries(usersByUsername)) {
    details[username] = mapUserToProfileDetails(user, { username });
  }

  console.log(`   ↳ ${Object.keys(details).length} detalhe(s) mapeado(s)`);
  for (const [username, error] of Object.entries(errors)) {
    console.warn(`   ⚠️ @${username}: ${error.message}`);
  }

  if (!args.dryRun) {
    saveJson(path.join(outDir, 'details.json'), details);
    console.log(`\n✅ Detalhes salvos em ${path.join(outDir, 'details.json')}`);
  } else {
    console.log('\n🧪 Dry-run: nenhum arquivo gravado.');
    console.log(JSON.stringify(details, null, 2));
  }

  return { details: Object.keys(details).length, errors: Object.keys(errors).length };
}

function delayRange(args) {
  const min = Number.isFinite(args.delayMin) && args.delayMin >= 0 ? args.delayMin : 5_000;
  const max = Number.isFinite(args.delayMax) && args.delayMax >= min ? args.delayMax : Math.max(min, 15_000);
  return [min, max];
}

/**
 * Executa a PoC de coleta de posts. Retorna o resumo (também gravado no
 * sandbox como report.json).
 */
export async function runBuiltinPoc(options = {}) {
  loadLocalEnv();

  const args = {
    limit: options.limit ?? null,
    dryRun: Boolean(options.dryRun),
    withGemini: Boolean(options.withGemini),
    useCache: Boolean(options.useCache),
    profileNames: options.profileNames ?? null,
    details: options.details ?? null,
    since: options.since ?? null,
    out: options.out ?? null,
    delayMin: options.delayMin ?? null,
    delayMax: options.delayMax ?? null,
  };

  const sessionId = process.env.INSTAGRAM_SESSION_ID;
  const geminiKey = args.withGemini ? process.env.GEMINI_API_KEY : null;
  const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const geminiCarouselModel = process.env.GEMINI_CAROUSEL_MODEL || 'gemini-3.5-flash';

  if (!sessionId) {
    throw new Error(
      'INSTAGRAM_SESSION_ID não definido. Configure no .env (conta dedicada). ' +
        'Guia: docs/INSTAGRAM_BUILTIN_POC.md.',
    );
  }

  const outDir = args.out ? path.resolve(args.out) : POC_OUTPUT_DIR;
  const imagesDir = path.join(outDir, 'images');

  if (args.details && args.details.length > 0) {
    return runDetailsMode(args, { sessionId, outDir });
  }

  let profiles = loadProfiles();
  if (args.profileNames && args.profileNames.length > 0) {
    const wanted = new Set(args.profileNames.map((username) => normalizeUsername(username)));
    profiles = profiles.filter((profile) => wanted.has(normalizeUsername(profile.username)));

    const found = new Set(profiles.map((profile) => normalizeUsername(profile.username)));
    const missing = [...wanted].filter((username) => !found.has(username));
    if (missing.length > 0) {
      console.warn(`⚠️ Perfis não encontrados/desativados: ${missing.map((u) => `@${u}`).join(', ')}`);
    }
  }

  if (profiles.length === 0) {
    console.log('⚠️ Nenhum perfil ativo para processar.');
    return { profiles: 0, activeEvents: 0, dryRun: args.dryRun };
  }

  const postsNewerThan = resolveCollectionWindow({
    since: args.since,
    envValue: process.env.APIFY_POSTS_NEWER_THAN,
  });
  const cutoffDate = windowToCutoffDate(postsNewerThan);
  const maxPostsCap = resolveMaxPostsPerProfile(process.env.MAX_POSTS_PER_PROFILE);

  console.log(`🧪 PoC builtin (sem Apify) — ${profiles.length} perfil(is)`);
  console.log(`   Modo: ${args.dryRun ? 'dry-run' : 'sandbox'}${args.withGemini ? ' | gemini' : ' | só heurístico'}`);
  console.log(`   Janela: ${postsNewerThan} (corte ${cutoffDate.toISOString()}) | limite por perfil: ${args.limit ?? maxPostsCap}`);
  console.log(`   Saída: ${outDir}`);
  console.log(`   Gemini: ${args.withGemini ? (geminiKey ? `${geminiModel} (carrossel: ${geminiCarouselModel})` : 'pendente (sem GEMINI_API_KEY)') : 'desligado (--with-gemini para ligar)'}`);

  // Health-check da sessão antes de percorrer a lista inteira.
  console.log(`\n🔑 Verificando sessão (@${profiles[0].username})...`);
  await checkSession(profiles[0].username, { sessionId });
  console.log('   ↳ sessão OK');

  const usernames = profiles.map((profile) => profile.username);
  const { usersByUsername, errors: fetchErrors } = await fetchProfiles(usernames, {
    sessionId,
    delayRangeMs: delayRange(args),
  });

  const cache = args.useCache && !args.dryRun ? loadJson(path.join(outDir, 'cache.json'), {}) : {};
  const cacheUpdates = {};
  const allItems = [];
  const newEvents = [];
  const summary = {
    profiles: profiles.length,
    profilesOk: Object.keys(usersByUsername).length,
    profilesFailed: Object.keys(fetchErrors).length,
    postsInWindow: 0,
    postsProcessed: 0,
    cached: 0,
    heuristic: 0,
    gemini: 0,
    skipped: 0,
    needsReview: 0,
    pendingGemini: 0,
    errors: 0,
    outsideCity: 0,
    geminiInputTokens: 0,
    geminiOutputTokens: 0,
  };

  for (const profile of profiles) {
    const user = usersByUsername[profile.username];
    if (!user) continue;

    const items = mapUserToPostItems(user, { username: profile.username });
    const inWindow = filterItemsByWindow(items, cutoffDate);
    const maxPosts = resolveMaxPosts(profile, { limit: args.limit, globalMax: maxPostsCap });
    const posts = inWindow.slice(0, maxPosts);

    summary.postsInWindow += inWindow.length;
    allItems.push(...posts.map((item) => ({ ...item, profileUsername: profile.username })));

    if (posts.length === 0) continue;
    console.log(`\n📱 @${profile.username}: ${posts.length} post(s) na janela (${items.length} coletados)`);

    for (const item of posts) {
      const cacheEntry = cache[item.id];
      if (args.useCache && cacheEntry) {
        summary.cached += 1;
        console.log(`  ⏭️  ${item.id} (cache sandbox: ${cacheEntry.method})`);
        continue;
      }

      summary.postsProcessed += 1;

      try {
        const result = await processPost({
          item,
          profile,
          args,
          geminiKey,
          geminiModel,
          geminiCarouselModel,
          imagesDir,
        });

        if (result.usage) {
          summary.geminiInputTokens += result.usage.promptTokenCount || 0;
          summary.geminiOutputTokens += result.usage.candidatesTokenCount || 0;
        }

        // Mesma regra da produção: posts de perfis de Maceió podem divulgar
        // eventos em outras cidades; descarta antes de gravar o cache.
        const localEvents = filterLocalEvents(result.events);
        const outsideCount = result.events.length - localEvents.length;
        if (outsideCount > 0) {
          summary.outsideCity += outsideCount;
          console.log(
            `  🌎 ${item.id}: ${outsideCount} evento(s) de outra cidade ignorado(s)`,
          );
        }
        result.events = localEvents;

        if (result.method === 'heuristic') summary.heuristic += 1;
        else if (result.method === 'gemini') summary.gemini += 1;
        else if (result.method === 'needs-review') summary.needsReview += 1;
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
          const icon = result.method === 'needs-review' ? '⚠️ ' : '•';
          console.log(`${icon} ${item.id} [${result.method}]${result.reason ? ` — ${result.reason}` : ''}`);
        }

        if (!args.dryRun && result.method !== 'error') {
          const entry = {
            processedAt: new Date().toISOString(),
            method: result.method,
            reason: result.reason || null,
            classification: result.classification || null,
            eventIds: result.events.map((event) => event.id),
            username: profile.username,
            permalink: item.url || null,
            mediaType: item.type || null,
            slideCount: result.slideCount ?? null,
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

  const merged = markWeekendHighlights(
    dedupeEvents(filterLocalEvents(pruneEvents(newEvents, 365))).sort((a, b) =>
      String(a.date).localeCompare(String(b.date)),
    ),
  );

  const report = {
    generatedAt: new Date().toISOString(),
    provider: 'builtin',
    window: postsNewerThan,
    cutoff: cutoffDate.toISOString(),
    withGemini: args.withGemini,
    dryRun: args.dryRun,
    summary: { ...summary, activeEvents: merged.length },
    fetchErrors,
  };

  if (!args.dryRun) {
    saveJson(path.join(outDir, 'events.json'), merged);
    saveJson(path.join(outDir, 'items.json'), allItems);
    saveJson(path.join(outDir, 'cache.json'), cache);
    saveJson(path.join(outDir, 'report.json'), report);
  }

  console.log('\n📊 Resumo da PoC');
  console.log(`   Perfis: ${summary.profilesOk}/${summary.profiles} OK (${summary.profilesFailed} falha(s))`);
  console.log(`   Posts na janela: ${summary.postsInWindow} | processados: ${summary.postsProcessed} | cache: ${summary.cached}`);
  console.log(`   Heurístico: ${summary.heuristic} | Gemini: ${summary.gemini} | Skipped: ${summary.skipped}`);
  console.log(`   Necessitam revisão: ${summary.needsReview} | Pendentes de Gemini: ${summary.pendingGemini} | Erros: ${summary.errors}`);
  console.log(`   Eventos de outra cidade ignorados: ${summary.outsideCity}`);
  console.log(`   Eventos extraídos: ${merged.length}`);

  if (summary.geminiInputTokens || summary.geminiOutputTokens) {
    console.log(
      `   Gemini tokens: ${summary.geminiInputTokens} entrada / ${summary.geminiOutputTokens} saída`,
    );
  }

  if (args.dryRun) {
    console.log('\n🧪 Dry-run: nenhum arquivo foi gravado.');
    if (merged.length > 0) console.log(JSON.stringify(merged.slice(0, 3), null, 2));
  } else {
    console.log(`\n✅ Sandbox atualizado em ${outDir}`);
    console.log('   Próximo passo: node scripts/compare-providers.mjs');
  }

  return report;
}

function isMainModule() {
  return Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

if (isMainModule()) {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error('❌', error.message);
    process.exit(1);
  }

  if (args.help) {
    printHelp();
  } else {
    runBuiltinPoc(args).catch((error) => {
      if (isSessionError(error)) {
        console.error('🔑 Erro de sessão (fatal):', error.message);
      } else {
        console.error('❌ Erro fatal:', error.message);
      }
      process.exit(1);
    });
  }
}
