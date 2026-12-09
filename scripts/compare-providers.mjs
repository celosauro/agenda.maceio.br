/**
 * Comparação de paridade: coletor builtin (PoC) vs. referência Apify.
 *
 * Dois modos:
 *
 * 1. Padrão (custo zero): confronta o sandbox da PoC
 *    (scripts/.poc-output/{items,events,cache}.json) com a base de produção
 *    (src/data/instagram-cache.json + instagram-events.json) na mesma janela.
 *    Somente LEITURA dos arquivos de produção.
 *
 * 2. --against-apify (centavos, pontual): roda o actor atual e o builtin
 *    contra os mesmos perfis/janela e diffa os itens brutos (ids, captions,
 *    timestamps, slides). Não reprocessa com Gemini: compara apenas a coleta.
 *
 * O relatório é impresso e gravado em scripts/.poc-output/parity-report.json.
 *
 * Uso:
 *   node scripts/compare-providers.mjs
 *   node scripts/compare-providers.mjs --since "2 days"
 *   node scripts/compare-providers.mjs --against-apify --profiles maikaimaceio,teatrodeodoro
 */
import path from 'path';
import { fileURLToPath } from 'url';

import { loadLocalEnv, PROJECT_ROOT } from './lib/env.js';
import { runActor } from './lib/apify-client.js';
import { checkSession, fetchProfiles } from './lib/instagram-web-client.js';
import { mapUserToPostItems } from './lib/instagram-web-mapper.js';
import { filterItemsByWindow, windowToCutoffDate } from './lib/collection-cutoff.js';
import { collectMediaSlides } from './lib/instagram-media.js';
import { loadJson, saveJson } from './lib/normalize.js';
import { normalizeUsername } from './lib/profile-sync.js';
import { resolveCollectionWindow } from './lib/collection-window.js';
import { POC_OUTPUT_DIR } from './fetch-instagram-builtin.js';

const CACHE_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'instagram-cache.json');
const EVENTS_FILE = path.join(PROJECT_ROOT, 'src', 'data', 'instagram-events.json');
const DEFAULT_ACTOR_ID = 'shu8hvrXbJbY3Eb9W';

function parseArgs(argv) {
  const args = {
    againstApify: false,
    profileNames: null,
    since: null,
    out: null,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--against-apify') args.againstApify = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--profiles') args.profileNames = parseUsernameList(argv[++i]);
    else if (arg.startsWith('--profiles=')) args.profileNames = parseUsernameList(arg.split('=')[1]);
    else if (arg === '--since') args.since = argv[++i];
    else if (arg.startsWith('--since=')) args.since = argv[++i];
    else if (arg === '--out') args.out = argv[++i];
    else if (arg.startsWith('--out=')) args.out = arg.split('=')[1];
    else throw new Error(`Argumento desconhecido: ${arg}`);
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
  console.log(`Uso: node scripts/compare-providers.mjs [opções]

Compara o coletor builtin (PoC) com a referência Apify.

Opções:
  --against-apify    Compara ao vivo: roda Apify + builtin nos mesmos perfis
  --profiles a,b     Perfis do modo ao vivo (obrigatório com --against-apify)
  --since JANELA     Janela de comparação (padrão: a do report da PoC ou 375 minutes)
  --out DIR          Diretório do sandbox (padrão: scripts/.poc-output)
  -h, --help         Mostra esta ajuda`);
}

function normalizeText(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function slidesSignature(item) {
  return collectMediaSlides(item).map((slide) => slide.mediaType || 'Unknown');
}

function slideUrlsSignature(item) {
  // URLs de CDN mudam entre coletas (assinaturas/expiração); comparamos só a
  // quantidade e o tipo de cada slide, que é o que importa para o Gemini.
  return collectMediaSlides(item).length;
}

/**
 * Diffa dois conjuntos de itens (formato Apify) pelo id.
 */
export function compareItemSets(referenceItems, builtinItems) {
  const refById = new Map(referenceItems.filter((i) => i?.id).map((i) => [String(i.id), i]));
  const builtinById = new Map(builtinItems.filter((i) => i?.id).map((i) => [String(i.id), i]));

  const missing = [];
  const extra = [];
  const matched = [];
  const divergences = [];

  for (const [id, ref] of refById) {
    const candidate = builtinById.get(id);
    if (!candidate) {
      missing.push({ id, shortCode: ref.shortCode, username: ref.ownerUsername });
      continue;
    }

    matched.push(id);

    const diffs = [];
    if (normalizeText(ref.caption) !== normalizeText(candidate.caption)) {
      diffs.push('caption');
    }
    const refTime = Date.parse(ref.timestamp || '');
    const candTime = Date.parse(candidate.timestamp || '');
    if (Number.isFinite(refTime) && Number.isFinite(candTime) && Math.abs(refTime - candTime) > 1000) {
      diffs.push('timestamp');
    }
    if ((ref.type || null) !== (candidate.type || null)) diffs.push('type');
    if (slideUrlsSignature(ref) !== slideUrlsSignature(candidate)) diffs.push('slideCount');
    else if (slidesSignature(ref).join(',') !== slidesSignature(candidate).join(',')) {
      diffs.push('slideTypes');
    }

    if (diffs.length > 0) {
      divergences.push({ id, shortCode: ref.shortCode, username: ref.ownerUsername, diffs });
    }
  }

  for (const [id, item] of builtinById) {
    if (!refById.has(id)) {
      extra.push({ id, shortCode: item.shortCode, username: item.ownerUsername });
    }
  }

  const coverage = refById.size > 0 ? matched.length / refById.size : 1;

  return {
    referenceCount: refById.size,
    builtinCount: builtinById.size,
    matched: matched.length,
    coverage,
    missing,
    extra,
    divergences,
  };
}

/**
 * Compara eventos extraídos pela PoC com os eventos de produção da mesma
 * janela, casando pelo id determinístico (ig-<username>-<mediaId>-<index>).
 */
export function compareEventSets(referenceEvents, builtinEvents) {
  const refById = new Map(referenceEvents.filter((e) => e?.id).map((e) => [e.id, e]));
  const builtinById = new Map(builtinEvents.filter((e) => e?.id).map((e) => [e.id, e]));

  const missing = [];
  const matched = [];
  const divergences = [];

  for (const [id, ref] of refById) {
    const candidate = builtinById.get(id);
    if (!candidate) {
      missing.push({ id, title: ref.title, date: ref.date, username: ref.sourceUsername });
      continue;
    }

    matched.push(id);
    const diffs = [];
    if (normalizeText(ref.title) !== normalizeText(candidate.title)) diffs.push('title');
    if (String(ref.date || '').slice(0, 10) !== String(candidate.date || '').slice(0, 10)) {
      diffs.push('date');
    }
    if (normalizeText(ref.location) !== normalizeText(candidate.location)) diffs.push('location');
    if ((ref.time || null) !== (candidate.time || null)) diffs.push('time');
    if ((ref.extraction || null) !== (candidate.extraction || null)) diffs.push('extraction');

    if (diffs.length > 0) divergences.push({ id, title: ref.title, diffs });
  }

  const extra = [...builtinById.keys()].filter((id) => !refById.has(id));
  const coverage = refById.size > 0 ? matched.length / refById.size : 1;

  return {
    referenceCount: refById.size,
    builtinCount: builtinById.size,
    matched: matched.length,
    coverage,
    missing,
    extra,
    divergences,
  };
}

function printItemReport(label, report) {
  console.log(`\n📦 Itens — ${label}`);
  console.log(`   Referência: ${report.referenceCount} | Builtin: ${report.builtinCount} | Casados: ${report.matched}`);
  console.log(`   Cobertura: ${(report.coverage * 100).toFixed(1)}%`);
  if (report.missing.length > 0) {
    console.log(`   Faltando no builtin (${report.missing.length}):`);
    for (const item of report.missing.slice(0, 10)) {
      console.log(`     - ${item.id} (@${item.username || '?'})`);
    }
  }
  if (report.extra.length > 0) {
    console.log(`   Extras no builtin (${report.extra.length}):`);
    for (const item of report.extra.slice(0, 10)) {
      console.log(`     - ${item.id} (@${item.username || '?'})`);
    }
  }
  if (report.divergences.length > 0) {
    console.log(`   Divergências de campo (${report.divergences.length}):`);
    for (const item of report.divergences.slice(0, 10)) {
      console.log(`     - ${item.id}: ${item.diffs.join(', ')}`);
    }
  }
}

function printEventReport(report) {
  console.log('\n🎭 Eventos extraídos');
  console.log(`   Produção (janela): ${report.referenceCount} | PoC: ${report.builtinCount} | Casados: ${report.matched}`);
  console.log(`   Cobertura: ${(report.coverage * 100).toFixed(1)}%`);
  if (report.missing.length > 0) {
    console.log(`   Faltando na PoC (${report.missing.length}):`);
    for (const event of report.missing.slice(0, 10)) {
      console.log(`     - ${event.id}: ${event.title} (${event.date})`);
    }
  }
  if (report.divergences.length > 0) {
    console.log(`   Divergências de campo (${report.divergences.length}):`);
    for (const event of report.divergences.slice(0, 10)) {
      console.log(`     - ${event.id}: ${event.diffs.join(', ')}`);
    }
  }
}

/**
 * Modo padrão: sandbox vs. base de produção (somente leitura).
 */
function compareAgainstProduction({ outDir, since }) {
  const report = loadJson(path.join(outDir, 'report.json'), null);
  const builtinItems = loadJson(path.join(outDir, 'items.json'), null);
  const builtinEvents = loadJson(path.join(outDir, 'events.json'), null);

  if (!builtinItems || !builtinEvents) {
    throw new Error(
      `Sandbox incompleto em ${outDir}. Rode antes: node scripts/fetch-instagram-builtin.js`,
    );
  }

  const windowValue = since || report?.window || resolveCollectionWindow({});
  const cutoff = windowToCutoffDate(windowValue);
  const cutoffMs = cutoff.getTime();

  const cache = loadJson(CACHE_FILE, {});
  const prodEvents = loadJson(EVENTS_FILE, []);

  // Referência de posts: entradas do cache de produção processadas dentro da
  // janela (processedAt aproxima o momento da coleta). O cache não guarda
  // caption/timestamp do post, então a comparação de itens aqui é por
  // presença; o diff completo de campos fica para o modo --against-apify.
  const cacheEntriesInWindow = Object.entries(cache).filter(([, entry]) => {
    const processedAt = Date.parse(entry?.processedAt || '');
    return Number.isFinite(processedAt) && processedAt >= cutoffMs;
  });

  const referenceItems = cacheEntriesInWindow.map(([id, entry]) => ({
    id,
    shortCode: null,
    ownerUsername: entry.username || null,
    caption: '',
    timestamp: entry.processedAt,
    type: entry.mediaType || null,
    childPosts: [],
    images: [],
    displayUrl: null,
  }));

  const builtinInWindow = filterItemsByWindow(builtinItems, cutoff);

  const itemReport = compareItemSets(referenceItems, builtinInWindow);
  // Presença é o sinal forte neste modo; captions não existem no cache.
  itemReport.fieldComparisonAvailable = false;

  const referenceEventIds = new Set(
    cacheEntriesInWindow.flatMap(([, entry]) => entry.eventIds || []),
  );
  const referenceEvents = prodEvents.filter((event) => referenceEventIds.has(event.id));

  const eventReport = compareEventSets(referenceEvents, builtinEvents);

  console.log(`🔍 Paridade builtin vs. produção (janela ${windowValue}, corte ${cutoff.toISOString()})`);
  console.log('   Referência: cache + eventos de produção (somente leitura).');
  printItemReport('cache de produção na janela', itemReport);
  console.log('   ℹ️ O cache não guarda caption/timestamp; para diff de campos use --against-apify.');
  printEventReport(eventReport);

  return {
    mode: 'production',
    window: windowValue,
    cutoff: cutoff.toISOString(),
    items: itemReport,
    events: eventReport,
  };
}

/**
 * Modo ao vivo: Apify + builtin nos mesmos perfis/janela. Compara itens
 * brutos; não reprocessa com Gemini (custo mínimo).
 */
async function compareAgainstApify({ outDir, since, profileNames }) {
  const token = process.env.APIFY_TOKEN;
  const sessionId = process.env.INSTAGRAM_SESSION_ID;

  if (!token) throw new Error('APIFY_TOKEN não definido (necessário para --against-apify).');
  if (!sessionId) throw new Error('INSTAGRAM_SESSION_ID não definido (necessário para --against-apify).');
  if (!profileNames || profileNames.length === 0) {
    throw new Error('--against-apify exige --profiles a,b (lote pequeno para custo mínimo).');
  }

  const windowValue = since || resolveCollectionWindow({});
  const cutoff = windowToCutoffDate(windowValue);

  console.log(`🔍 Paridade ao vivo — ${profileNames.length} perfil(is), janela ${windowValue}`);

  console.log('\n☁️ Apify (referência)...');
  const apifyItems = await runActor({
    token,
    actorId: process.env.APIFY_ACTOR_ID || DEFAULT_ACTOR_ID,
    input: {
      directUrls: profileNames.map((username) => `https://www.instagram.com/${username}`),
      resultsType: 'posts',
      resultsLimit: 12,
      onlyPostsNewerThan: windowValue,
    },
  });
  console.log(`   ↳ ${apifyItems.length} item(ns)`);

  console.log('\n🔑 Builtin (PoC)...');
  await checkSession(profileNames[0], { sessionId });
  const { usersByUsername, errors } = await fetchProfiles(profileNames, { sessionId });
  const builtinItems = [];
  for (const [username, user] of Object.entries(usersByUsername)) {
    builtinItems.push(...mapUserToPostItems(user, { username }));
  }
  const builtinInWindow = filterItemsByWindow(builtinItems, cutoff);
  console.log(`   ↳ ${builtinInWindow.length} item(ns) na janela`);
  for (const [username, error] of Object.entries(errors)) {
    console.warn(`   ⚠️ @${username}: ${error.message}`);
  }

  const itemReport = compareItemSets(apifyItems, builtinInWindow);
  printItemReport('Apify ao vivo', itemReport);

  return {
    mode: 'against-apify',
    window: windowValue,
    cutoff: cutoff.toISOString(),
    profiles: profileNames,
    items: itemReport,
    fetchErrors: errors,
  };
}

async function main() {
  loadLocalEnv();

  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error('❌', error.message);
    process.exit(1);
  }

  if (args.help) {
    printHelp();
    return;
  }

  const outDir = args.out ? path.resolve(args.out) : POC_OUTPUT_DIR;

  const result = args.againstApify
    ? await compareAgainstApify({ outDir, since: args.since, profileNames: args.profileNames })
    : compareAgainstProduction({ outDir, since: args.since });

  result.generatedAt = new Date().toISOString();

  const coverage = result.items?.coverage ?? 1;
  const verdict = coverage >= 0.95 ? '✅ ATENDE' : '⚠️ ABAIXO DO CRITÉRIO';
  console.log(`\n🏁 Critério de aceite (cobertura ≥ 95%): ${verdict} (${(coverage * 100).toFixed(1)}%)`);

  saveJson(path.join(outDir, 'parity-report.json'), result);
  console.log(`\n✅ Relatório salvo em ${path.join(outDir, 'parity-report.json')}`);
}

function isMainModule() {
  return Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

if (isMainModule()) {
  main().catch((error) => {
    console.error('❌ Erro fatal:', error.message);
    process.exit(1);
  });
}
