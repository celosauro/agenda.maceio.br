/**
 * Pipeline de eventos do Instagram.
 *
 * Fluxo:
 *   Apify (posts) -> parser heurístico -> Gemini (programações/carrosséis e
 *   fallback) -> normalização -> dedupe -> prune -> destaques ->
 *   src/data/instagram-events.json
 *
 * Uso:
 *   npm run fetch:instagram
 *   npm run fetch:instagram -- --limit 1 --dry-run
 *   npm run fetch:instagram -- --profile maikaimaceio --force
 *   npm run fetch:instagram -- --profiles teatrodeodoro --reprocess-skipped
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { loadLocalEnv, PROJECT_ROOT } from '../lib/env.js';
import { runActor } from '../lib/apify-client.js';
import { parseCaption } from '../lib/caption-parser.js';
import { classifyPost, isCulturalVenue } from '../lib/classification.js';
import {
  applyCuratedContext,
  buildCuratedCacheIndex,
  curatedCacheEntrySatisfied,
  isCuratedPostActive,
  loadCuratedPosts,
  mergeCuratedProfiles,
  postShortcode,
  shouldReprocessCuratedCacheEntry,
} from '../lib/curated-posts.js';
import { extractEventsWithGemini } from '../lib/event-extractor.js';
import { collectMediaSlides } from '../lib/instagram-media.js';
import { markWeekendHighlights } from '../lib/highlights.mjs';
import { filterLocalEvents } from '../lib/local-events.mjs';
import {
  carryMergedIds,
  dedupeEvents,
  imageFilename,
  loadJson,
  normalizeEvent,
  pruneEvents,
  removeOrphanImages,
  saveJson,
  todayInMaceio,
} from '../lib/normalize.js';
import { normalizeUsername } from '../lib/profile-sync.js';
import { localDay } from '../lib/collection-plan.mjs';
import { collectRound, DEFAULT_POST_ACTOR_ID } from '../lib/post-scraper.js';
import {
  resolveCollectionWindow,
  resolveMaxPosts,
  resolveMaxPostsPerProfile,
} from '../lib/collection-window.js';

const PROFILES_FILE = path.join(PROJECT_ROOT, 'scripts', 'ingest', 'instagram-profiles.json');
const OUTPUT_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'instagram-events.json');
const CACHE_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'instagram-cache.json');
const CURATED_POSTS_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'curated-posts.json');
const IMAGES_DIR = path.join(PROJECT_ROOT, 'public', 'images', 'instagram');

// Versão do formato/classificação do cache. Entradas antigas continuam válidas;
// o campo serve para auditoria e futuras migrações.
const PIPELINE_VERSION = 2;

const DEFAULT_ACTOR_ID = 'shu8hvrXbJbY3Eb9W';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36';

function parseArgs(argv) {
  const args = {
    limit: null,
    dryRun: false,
    force: false,
    reprocessSkipped: false,
    profile: null,
    profileNames: null,
    post: null,
    posts: null,
    postsFile: null,
    curatedPosts: false,
    curatedFile: null,
    detect: false,
    retryUrls: [],
    since: null,
    chunkOut: null,
    imagesOut: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--force') args.force = true;
    else if (arg === '--reprocess-skipped') args.reprocessSkipped = true;
    else if (arg === '--curated-posts') args.curatedPosts = true;
    else if (arg === '--detect') args.detect = true;
    else if (arg === '--retry') args.retryUrls = argv[++i].split(',').filter(Boolean);
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--limit') args.limit = Number(argv[++i]);
    else if (arg.startsWith('--limit=')) args.limit = Number(arg.split('=')[1]);
    else if (arg === '--profile') args.profile = argv[++i];
    else if (arg.startsWith('--profile=')) args.profile = arg.split('=')[1];
    else if (arg === '--profiles') args.profileNames = parseUsernameList(argv[++i]);
    else if (arg.startsWith('--profiles=')) args.profileNames = parseUsernameList(arg.split('=')[1]);
    else if (arg === '--post') args.post = argv[++i];
    else if (arg.startsWith('--post=')) args.post = arg.split('=')[1];
    else if (arg === '--posts') args.posts = parsePostList(argv[++i]);
    else if (arg.startsWith('--posts=')) args.posts = parsePostList(arg.split('=')[1]);
    else if (arg === '--posts-file') args.postsFile = argv[++i];
    else if (arg.startsWith('--posts-file=')) args.postsFile = arg.split('=')[1];
    else if (arg === '--curated-file') args.curatedFile = argv[++i];
    else if (arg.startsWith('--curated-file=')) args.curatedFile = arg.split('=')[1];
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

function parsePostList(value = '') {
  return String(value)
    .split(/[\s,]+/)
    .map((url) => url.trim())
    .filter((url) => /instagram\.com\/(?:[^/\s]+\/)?(?:p|reel|reels)\//i.test(url));
}

/** Remove URLs repetidas comparando o shortcode do post, não a query string. */
function dedupePostUrls(urls = []) {
  const seen = new Set();
  const result = [];

  for (const url of urls) {
    const key = postShortcode(url) || String(url);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(url);
  }

  return result;
}

function printHelp() {
  console.log(`Uso: npm run fetch:instagram -- [opções]

Opções:
  --limit N          Máximo de posts por perfil (sobrepõe maxPosts)
  --profile USER     Processa apenas um perfil
  --profiles a,b,c   Processa apenas os perfis informados (lote da matrix)
  --post URL         Processa um post/reel avulso (backfill)
  --posts a,b        Processa vários posts/reels avulsos (backfill em lote)
  --posts-file FILE  Lê URLs de posts/reels de um arquivo (um por linha)
  --curated-posts    Processa os posts da aba "Posts" (src/data/curated-posts.json)
  --curated-file F   Usa outro JSON de posts curados (teste/local)
  --since JANELA     Força a janela de coleta (ex.: "7 hours", "2 days", 2026-12-01)
  --detect           Rodada em duas etapas com o actor de posts; exige
                     --profiles, --since e --chunk-out
  --retry URLS       Com --detect: posts que falharam, a tentar pelo link
  --chunk-out DIR    Modo parcial: grava eventos/cache do lote em DIR
  --images-out DIR   Salva imagens em DIR (padrão: public/images/instagram)
  --dry-run          Não grava JSON, cache nem imagens
  --force            Ignora o cache e reprocessa todos os posts
  --reprocess-skipped  Reprocessa posts 'skipped' de perfis culturais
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

/**
 * Carrega um slide para memória, reaproveitando arquivos já baixados.
 *
 * O download é separado da gravação: em carrosséis baixamos todos os slides
 * para o Gemini, mas só gravamos em disco os slides usados por algum evento.
 */
async function loadImage(item, profile, { slide = null, imagesDir = IMAGES_DIR } = {}) {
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
  const sharedDest = path.join(IMAGES_DIR, filename);

  try {
    // Reaproveita imagens já baixadas: primeiro no diretório do lote, depois
    // no diretório versionado (comum entre execuções).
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
      headers: { 'User-Agent': USER_AGENT },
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

function groupItemsByProfile(
  items,
  profiles,
  maxPostsByUsername = new Map(),
  { postMode = false } = {},
) {
  const grouped = Object.fromEntries(
    profiles.map((profile) => [
      profile.username,
      {
        profile,
        posts: [],
        maxPosts: postMode
          ? Number.POSITIVE_INFINITY
          : maxPostsByUsername.get(profile.username) ?? resolveMaxPosts(profile),
      },
    ]),
  );

  for (const item of items) {
    if (!item?.id || !item?.shortCode) continue;

    const username = usernameFromInputUrl(item.inputUrl) || item.ownerUsername;
    let bucket = grouped[username] || grouped[item.ownerUsername];

    // Backfill de post avulso de um perfil que ainda não está na config.
    if (!bucket && postMode && item.ownerUsername) {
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
        maxPosts: Number.POSITIVE_INFINITY,
      };
      grouped[item.ownerUsername] = bucket;
    }

    if (!bucket) continue;
    if (bucket.posts.length >= bucket.maxPosts) continue;

    bucket.posts.push(item);
  }

  return Object.values(grouped);
}

async function processPost({
  item,
  profile,
  args,
  geminiKey,
  geminiModel,
  geminiCarouselModel,
  imagesDir,
  curated = false,
}) {
  const heuristic = parseCaption(item, profile);
  const slides = collectMediaSlides(item);
  const slideCount = slides.length;
  const classification = classifyPost({ profile, item, heuristic, slideCount });
  // Um post curado foi escolhido a dedo: se o parser não encontrou evento,
  // vale a pena mandar a imagem para o Gemini em vez de descartar de imediato.
  const useGemini =
    classification.method === 'gemini' ||
    (curated && classification.method === 'skip');

  // Carrosséis/programações precisam de todos os slides; posts heurísticos só
  // precisam da capa para a thumbnail.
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
    // Carrosséis/programações têm mais slides e detalhes; o modelo completo
    // reduz omissões de eventos em relação ao Flash-Lite.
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
      // Programação de espaço cultural sem eventos extraíveis não pode virar
      // um "skipped" silencioso: fica para revisão manual.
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
 * Executa o pipeline de posts. Pode ser chamado pelo CLI ou pelo sync.
 */
export async function runPipeline(options = {}) {
  loadLocalEnv();

  const args = {
    limit: options.limit ?? null,
    dryRun: Boolean(options.dryRun),
    force: Boolean(options.force),
    reprocessSkipped: Boolean(options.reprocessSkipped),
    profile: options.profile ?? null,
    profileNames: options.profileNames ?? null,
    post: options.post ?? null,
    posts: Array.isArray(options.posts) ? options.posts : null,
    postsFile: options.postsFile ?? null,
    curatedPosts: Boolean(options.curatedPosts),
    curatedFile: options.curatedFile ?? null,
    detect: Boolean(options.detect),
    retryUrls: options.retryUrls ?? [],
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
  const geminiKey =
    options.geminiKey !== undefined ? options.geminiKey : process.env.GEMINI_API_KEY;
  const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const geminiCarouselModel = process.env.GEMINI_CAROUSEL_MODEL || 'gemini-3.5-flash';

  if (!apifyToken) {
    throw new Error('APIFY_TOKEN não definido. Configure no .env ou como variável de ambiente.');
  }

  if (args.detect && !(args.profileNames?.length > 0 && args.since && args.chunkOut)) {
    throw new Error('--detect exige --profiles, --since e --chunk-out.');
  }

  // A curadoria lista posts específicos de perfis que não ficam em Maceió.
  // O JSON é gerado por `npm run sync:curated-posts` a partir da aba "Posts".
  const curatedFile = args.curatedFile
    ? path.resolve(args.curatedFile)
    : CURATED_POSTS_FILE;
  const curatedData = loadCuratedPosts(curatedFile);
  const today = todayInMaceio();
  const activeCuratedPosts = (curatedData.posts || []).filter((post) =>
    isCuratedPostActive(post, today),
  );
  const curatedByShortcode = new Map(
    activeCuratedPosts
      .map((post) => [post.shortcode || postShortcode(post.url), post])
      .filter(([shortcode]) => shortcode),
  );

  const cliPostUrls = [];
  if (args.post) cliPostUrls.push(String(args.post).trim());
  if (Array.isArray(args.posts)) cliPostUrls.push(...args.posts);
  if (args.postsFile) {
    const postsFile = path.resolve(args.postsFile);
    if (!fs.existsSync(postsFile)) {
      throw new Error(`Arquivo de posts não encontrado: ${postsFile}`);
    }
    cliPostUrls.push(...parsePostList(fs.readFileSync(postsFile, 'utf-8')));
  }
  const uniqueCliPostUrls = dedupePostUrls(cliPostUrls.filter(Boolean));

  let profiles = Array.isArray(options.profiles) ? options.profiles : loadProfiles();
  profiles = profiles.filter((profile) => profile.enabled !== false);
  const monitoredProfiles = profiles;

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

  // O cache também serve para não gastar Apify/Gemini em posts curados que já
  // renderam eventos. Posts sem eventos precisam ser reprocessados: podem ter
  // sido descartados pelo filtro de cidade antes da curadoria existir.
  const cache = loadJson(CACHE_FILE, {});
  const curatedCacheIndex = buildCuratedCacheIndex(cache);
  const pendingCuratedUrls = [];
  let curatedCached = 0;

  if (args.curatedPosts) {
    for (const post of activeCuratedPosts) {
      const shortcode = post.shortcode || postShortcode(post.url);
      const cachedEntry = curatedCacheIndex.get(shortcode);
      const satisfied = curatedCacheEntrySatisfied(cachedEntry);
      // Sem GEMINI_API_KEY não há como concluir um post pendente; evita gastar
      // Apify a cada execução até a chave estar disponível.
      const pendingWithoutGemini =
        cachedEntry?.method === 'pending-gemini' && !geminiKey;

      if (!args.force && (satisfied || pendingWithoutGemini)) {
        curatedCached += 1;
        continue;
      }

      pendingCuratedUrls.push(post.url);
    }
  }

  // `--curated-posts` nunca cai no modo de perfis: sem posts ativos/pendentes,
  // a execução termina sem varrer todos os perfis monitorados.
  if (args.curatedPosts && activeCuratedPosts.length === 0) {
    console.log('⚠️ Nenhum post curado ativo para processar.');
    return { profiles: 0, activeEvents: 0, dryRun: args.dryRun, curated: 0, curatedCached };
  }

  const requestPostUrls = dedupePostUrls([...uniqueCliPostUrls, ...pendingCuratedUrls]);

  if (args.curatedPosts && requestPostUrls.length === 0) {
    console.log(
      `✅ Nenhum post curado pendente (${curatedCached} já capturado(s) no cache).`,
    );
    return {
      profiles: 0,
      activeEvents: 0,
      dryRun: args.dryRun,
      curated: activeCuratedPosts.length,
      curatedCached,
    };
  }

  const postMode = requestPostUrls.length > 0;

  // Perfis de posts curados podem não estar na lista monitorada. Nesse caso,
  // a planilha fornece categoria/local/endereço padrão para a extração.
  if (postMode && activeCuratedPosts.length > 0) {
    profiles = mergeCuratedProfiles(profiles, curatedData.profiles);
  }

  const chunkMode = Boolean(args.chunkOut);
  const imagesDir = args.imagesOut
    ? path.resolve(args.imagesOut)
    : chunkMode
      ? path.join(path.resolve(args.chunkOut), 'images')
      : IMAGES_DIR;

  if (!postMode && profiles.length === 0) {
    console.log('⚠️ Nenhum perfil ativo para processar.');
    return { profiles: 0, activeEvents: 0, dryRun: args.dryRun };
  }

  const postsNewerThan = postMode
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
    postMode
      ? `🚀 Instagram pipeline (apify) — ${requestPostUrls.length} post(s) avulso(s)`
      : `🚀 Instagram pipeline (apify) — ${profiles.length} perfil(is)`,
  );
  console.log(`   Modo: ${args.dryRun ? 'dry-run' : 'gravação'}${args.force ? ' | force' : ''}${args.reprocessSkipped ? ' | reprocess-skipped' : ''}${chunkMode ? ' | chunk' : ''}`);
  console.log(`   Gemini: ${geminiKey ? `${geminiModel} (carrossel: ${geminiCarouselModel})` : 'desativado (sem GEMINI_API_KEY)'}`);
  if (args.curatedPosts) {
    console.log(
      `   Curadoria: ${activeCuratedPosts.length} ativo(s), ${curatedCached} no cache, ` +
        `${pendingCuratedUrls.length} a processar`,
    );
  }
  if (!postMode) {
    console.log(`   Janela: ${postsNewerThan} | limite por perfil: ${args.limit ?? maxPostsCap}`);
  }
  if (chunkMode) console.log(`   Saída parcial: ${path.resolve(args.chunkOut)}`);

  // O relatório nasce como falha e só vira sucesso no fim: um lote interrompido
  // não pode avançar a janela de coleta dos seus perfis.
  const saveReport = (report) => {
    if (args.detect && !args.dryRun) {
      saveJson(path.join(path.resolve(args.chunkOut), 'report.json'), report);
    }
  };
  let report = {
    usernames: profiles.map((profile) => profile.username),
    startedAt: new Date().toISOString(),
    since: postsNewerThan,
    ok: false,
    rows: 0,
    known: 0,
    fresh: 0,
    detailed: 0,
    costUsd: 0,
    lagMinutes: [],
    failedUrls: [],
    retriedUrls: [],
  };
  saveReport(report);

  const fetchBuckets = async () => {
    const input = postMode
      ? {
          directUrls: requestPostUrls,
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
      postMode
        ? `\n☁️ Apify: ${requestPostUrls.length} post(s) avulso(s)...`
        : `\n☁️ Apify: ${input.directUrls.length} perfil(is), janela ${postsNewerThan}...`,
    );
    const items = await runActor({ token: apifyToken, actorId, input });
    console.log(`   ↳ ${items.length} itens recebidos`);

    // Garante que o corte de maxPosts use os posts mais recentes, mesmo que o
    // actor devolva os itens em outra ordem.
    const sortedItems = [...items].sort((a, b) => {
      const timeA = Date.parse(a?.timestamp || '') || 0;
      const timeB = Date.parse(b?.timestamp || '') || 0;
      return timeB - timeA;
    });

    return groupItemsByProfile(sortedItems, profiles, maxPostsByUsername, {
      postMode,
    });
  };

  let buckets;

  if (args.detect) {
    const limit = args.limit ?? maxPostsCap;
    console.log(`\n☁️ Apify: ${profiles.length} perfil(is) desde ${postsNewerThan}...`);
    const { posts, ...totals } = await collectRound({
      token: apifyToken,
      actorId: process.env.APIFY_POST_ACTOR_ID || DEFAULT_POST_ACTOR_ID,
      usernames: report.usernames,
      since: postsNewerThan,
      limit,
      profiles: monitoredProfiles,
      cache,
      retryUrls: args.retryUrls,
      geminiAvailable: Boolean(geminiKey),
      ...(options.runActorImpl ? { runActorImpl: options.runActorImpl } : {}),
    });
    report = { ...report, ...totals, fresh: posts.length };
    console.log(
      `   ↳ ${totals.rows} linha(s), ${totals.known} já conhecido(s), ` +
        `${posts.length} novo(s), ${totals.detailed} detalhado(s)`,
    );

    const byProfile = new Map();
    for (const { item, profile } of posts) {
      const bucket = byProfile.get(profile.username) || { profile, posts: [] };
      bucket.posts.push(item);
      byProfile.set(profile.username, bucket);
    }
    buckets = [...byProfile.values()];
  } else {
    buckets = await fetchBuckets();
  }

  const markFailed = (item) => {
    if (args.detect) report.failedUrls.push(item.url);
  };

  const existingEvents = args.dryRun || chunkMode ? [] : loadJson(OUTPUT_FILE, []);
  const cacheUpdates = {};

  const newEvents = [];
  const replacedEventIds = new Set();
  const summary = {
    posts: 0,
    cached: 0,
    outOfScope: 0,
    curated: 0,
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

  for (const bucket of buckets) {
    const { profile, posts } = bucket;
    if (posts.length === 0) continue;

    console.log(`\n📱 @${profile.username}: ${posts.length} post(s)`);

    for (const item of posts) {
      summary.posts += 1;

      const cacheEntry = cache[item.id];
      const curatedPost = curatedByShortcode.get(
        postShortcode(item.url || item.permalink || item.inputUrl),
      );

      // No modo de reprocessamento, só entram posts que já foram marcados como
      // skipped. Posts nunca vistos ficam para uma coleta normal.
      if (args.reprocessSkipped && !cacheEntry) {
        summary.outOfScope += 1;
        console.log(`  ⏭️  ${item.id} (fora do modo reprocess-skipped)`);
        continue;
      }

      // `--reprocess-skipped` só destrava posts de perfis culturais que foram
      // descartados como "not-a-cultural-event". Para os demais, use --force.
      const reprocessSkipped =
        args.reprocessSkipped &&
        cacheEntry?.method === 'skipped' &&
        isCulturalVenue(profile);
      // Posts curados sem eventos no cache são reprocessados: o descarte pode
      // ter vindo do filtro de cidade antes da curadoria existir.
      const retryCurated = curatedPost && shouldReprocessCuratedCacheEntry(cacheEntry);
      const ignoreCache = args.force || reprocessSkipped || retryCurated;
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
          geminiCarouselModel,
          imagesDir,
          curated: Boolean(curatedPost),
        });

        if (result.usage) {
          summary.geminiInputTokens += result.usage.promptTokenCount || 0;
          summary.geminiOutputTokens += result.usage.candidatesTokenCount || 0;
        }

        if (curatedPost) {
          result.events = result.events.map((event) => applyCuratedContext(event, curatedPost));
          summary.curated += 1;
        }

        // Posts de perfis de Maceió podem divulgar eventos em outras cidades.
        // Descarta antes de gravar o cache para não guardar ids que não serão
        // publicados na agenda. Eventos de posts curados já chegam com
        // `cityOverride` e passam pelo filtro.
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

        if (['error', 'pending-gemini'].includes(result.method)) markFailed(item);

        const postedAt = Number.isFinite(Date.parse(item.timestamp || ''))
          ? new Date(item.timestamp)
          : null;
        if (postedAt && result.method !== 'error') {
          report.lagMinutes.push(Math.round((Date.now() - postedAt.getTime()) / 60_000));
        }

        if (!args.dryRun && result.method !== 'error') {
          // Um post reprocessado pode mudar de quantidade/ordem de eventos.
          // Removemos os ids antigos antes de mesclar os novos.
          const definitive = !['pending-gemini', 'error'].includes(result.method);
          if (definitive) {
            for (const eventId of cacheEntry?.eventIds || []) replacedEventIds.add(eventId);
          }

          const entry = {
            version: PIPELINE_VERSION,
            processedAt: new Date().toISOString(),
            method: result.method,
            reason: result.reason || null,
            classification: result.classification || null,
            eventIds: result.events.map((event) => event.id),
            outsideCity: outsideCount > 0,
            curated: Boolean(curatedPost),
            username: profile.username,
            postedAt: postedAt ? postedAt.toISOString() : null,
            sameDay:
              postedAt !== null &&
              result.events.some((event) => String(event.date).slice(0, 10) === localDay(postedAt)),
            permalink: item.url || item.permalink || null,
            mediaType: item.type || null,
            slideCount: result.slideCount ?? null,
          };

          cache[item.id] = entry;
          cacheUpdates[item.id] = entry;
        }
      } catch (error) {
        summary.errors += 1;
        markFailed(item);
        console.error(`  ❌ ${item.id}: ${error.message}`);
      }
    }
  }

  const baseEvents =
    replacedEventIds.size > 0
      ? existingEvents.filter((event) => !replacedEventIds.has(event.id))
      : existingEvents;

  const replacedEvents = existingEvents.filter((event) => replacedEventIds.has(event.id));

  // Recalcula os destaques a cada coleta: o fim de semana em curso (sexta a
  // domingo, America/Maceio) define quem entra no carrossel da home.
  const merged = markWeekendHighlights(
    dedupeEvents(filterLocalEvents(pruneEvents([...baseEvents, ...carryMergedIds(replacedEvents, newEvents)], 365))).sort(
      (a, b) => String(a.date).localeCompare(String(b.date)),
    ),
  );

  let removedImages = 0;

  if (!args.dryRun) {
    if (chunkMode) {
      const chunkDir = path.resolve(args.chunkOut);
      saveJson(path.join(chunkDir, 'events.json'), merged);
      saveJson(path.join(chunkDir, 'cache.json'), cacheUpdates);
      saveReport({ ...report, ok: true });
    } else {
      saveJson(OUTPUT_FILE, merged);
      saveJson(CACHE_FILE, cache);
      removedImages = removeOrphanImages(IMAGES_DIR, merged);
    }
  }

  console.log('\n📊 Resumo');
  console.log(`   Posts processados: ${summary.posts}`);
  console.log(`   Cache: ${summary.cached}`);
  console.log(`   Fora do reprocess-skipped: ${summary.outOfScope}`);
  console.log(`   Heurístico: ${summary.heuristic}`);
  console.log(`   Gemini: ${summary.gemini}`);
  console.log(`   Skipped: ${summary.skipped}`);
  console.log(`   Necessitam revisão: ${summary.needsReview}`);
  console.log(`   Pendentes de Gemini: ${summary.pendingGemini}`);
  console.log(`   Fora de Maceió ignorados: ${summary.outsideCity}`);
  console.log(`   Erros: ${summary.errors}`);
  if (args.curatedPosts) {
    console.log(`   Posts curados processados: ${summary.curated}`);
    console.log(`   Posts curados já no cache: ${curatedCached}`);
  }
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
    curatedCached,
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
