#!/usr/bin/env node
/**
 * Publica no Instagram um carrossel já gerado (Rola hoje ou Fim de semana).
 *
 * Modos (escolha exatamente um):
 *   --dry-run   valida manifest, slides, legenda, alt, estado e URLs públicas;
 *               não chama a API de escrita;
 *   --stage     cria os containers filhos + CAROUSEL e para em FINISHED, sem
 *               media_publish (os containers expiram em 24 h);
 *   --approve   publica de verdade (media_publish) e grava o estado.
 *
 * Códigos de saída: 0 = ok; 3 = ignorado (já publicado, janela vencida, mídia
 * duplicada ou publicação desativada); 1 = erro.
 *
 * O diretório vem de out/instagram/hoje/<data> (today) ou out/instagram/<sexta>
 * (weekend); a chave de idempotência é `${kind}:${referenceDate}`.
 *
 * Guia: docs/INSTAGRAM_PUBLISHING.md
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { PROJECT_ROOT, loadLocalEnv } from '../lib/env.js';
import { findCampaign, readCampaigns } from '../lib/sponsorship.mjs';
import {
  createCarouselItem,
  createCarouselContainer,
  waitForContainer,
  publishContainer,
  getMediaPermalink,
  listRecentMedia,
} from '../lib/instagram-api.mjs';
import {
  SUPPORTED_KINDS,
  loadPublishPlan,
  readState,
  upsertStateEntry,
  stateEntryFor,
  isStale,
  findDuplicateMedia,
  todayInMaceio,
} from '../lib/instagram-publish.mjs';

loadLocalEnv(path.join(PROJECT_ROOT, '.env.local'));
loadLocalEnv();

const EXIT_OK = 0;
const EXIT_ERROR = 1;
const EXIT_SKIP = 3;
const DEFAULT_STATE_FILE = 'src/data/instagram-posts.json';
const URL_CHECK_ATTEMPTS = 6;
const URL_CHECK_INTERVAL_MS = 5000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function printHelp() {
  console.log(`Uso: npm run ig:publish -- --dir <diretório> [opções]

Modo (obrigatório, escolha um):
  --dry-run            Valida arquivos, estado e URLs públicas sem escrever na API
  --stage              Cria os containers do carrossel sem publicar (expiram em 24 h)
  --approve            Publica de verdade e grava o estado

Opções:
  --dir DIR            Diretório gerado pelo carrossel (manifest.json, slides, caption.txt, alt-text.txt)
  --kind today|weekend Confere o manifest.kind (opcional; padrão = o do manifest)
  --base-url URL       Base pública das imagens (padrão: SITE_URL/social/<kind>/<data>/)
  --state-file ARQ     Estado de idempotência (padrão: ${DEFAULT_STATE_FILE})
  --report ARQ         Grava um JSON com o resultado (usado pelo workflow)
  --campaign ID        Marca o post como peça da campanha patrocinada ID
                       (src/data/sponsored-campaigns.json) para a coleta de insights
  --skip-url-check     Não verifica as URLs públicas (só para validação local)
  --help               Mostra esta ajuda

Exemplos:
  npm run ig:publish -- --dir out/instagram/hoje/2026-12-15 --dry-run --skip-url-check
  npm run ig:publish -- --dir out/instagram/2026-12-18 --stage
  npm run ig:publish -- --dir out/instagram/2026-12-18 --approve

Variáveis: IG_ACCESS_TOKEN, IG_USER_ID, IG_API_VERSION, IG_PUBLISH_ENABLED
(IG_PUBLISH_ENABLED diferente de "true" bloqueia --stage e --approve).`);
}

function setMode(args, mode) {
  if (args.mode && args.mode !== mode) {
    throw new Error('Use apenas um entre --dry-run, --stage e --approve.');
  }
  args.mode = mode;
}

function parseArgs(argv) {
  const args = {
    dir: '',
    kind: '',
    baseUrl: '',
    stateFile: DEFAULT_STATE_FILE,
    report: '',
    campaign: '',
    mode: '',
    skipUrlCheck: false,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    let arg = argv[index];
    let inline;

    if (arg.startsWith('--') && arg.includes('=')) {
      const at = arg.indexOf('=');
      inline = arg.slice(at + 1);
      arg = arg.slice(0, at);
    }

    const take = () => {
      if (inline !== undefined) return inline;
      index += 1;
      if (index >= argv.length) throw new Error(`${arg} exige um valor.`);
      return argv[index];
    };

    switch (arg) {
      case '--dir':
        args.dir = take();
        break;
      case '--kind':
        args.kind = take();
        break;
      case '--base-url':
        args.baseUrl = take();
        break;
      case '--state-file':
        args.stateFile = take();
        break;
      case '--report':
        args.report = take();
        break;
      case '--campaign':
        args.campaign = take();
        break;
      case '--dry-run':
        setMode(args, 'dry-run');
        break;
      case '--stage':
        setMode(args, 'stage');
        break;
      case '--approve':
        setMode(args, 'approve');
        break;
      case '--skip-url-check':
        args.skipUrlCheck = true;
        break;
      case '--help':
      case '-h':
        args.help = true;
        break;
      default:
        throw new Error(`Argumento desconhecido: ${arg}`);
    }
  }

  if (!args.help) {
    if (!args.dir) throw new Error('Informe --dir <diretório do carrossel>.');
    if (!args.mode) throw new Error('Escolha um modo: --dry-run, --stage ou --approve.');
    if (args.kind && !SUPPORTED_KINDS.includes(args.kind)) {
      throw new Error('--kind deve ser today ou weekend.');
    }
  }

  return args;
}

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Defina ${name} no .env.local (ou nos secrets do Environment instagram).`,
    );
  }
  return value;
}

function publishEnabled() {
  const raw = process.env.IG_PUBLISH_ENABLED?.trim().toLowerCase();
  return !raw || raw === 'true';
}

function writeStepSummary(payload) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;

  const lines = [
    `### Publicação Instagram — ${payload.kind || '?'} ${payload.referenceDate || '?'}`,
    '',
    `- status: \`${payload.status}\``,
  ];
  if (payload.reason) lines.push(`- motivo: \`${payload.reason}\``);
  if (payload.mediaId) lines.push(`- mediaId: \`${payload.mediaId}\``);
  if (payload.permalink) lines.push(`- permalink: ${payload.permalink}`);
  lines.push('');

  try {
    fs.appendFileSync(file, `${lines.join('\n')}\n`);
  } catch {
    // Step summary é opcional.
  }
}

function writeReport(args, payload) {
  const report = { ...payload, writtenAt: new Date().toISOString() };
  writeStepSummary(report);
  if (!args.report) return;

  const file = path.resolve(PROJECT_ROOT, args.report);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}

async function checkPublicUrls(plan, { attempts = 1, intervalMs = URL_CHECK_INTERVAL_MS } = {}) {
  for (const slide of plan.slides) {
    let lastError = '';

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const response = await fetch(slide.imageUrl, {
          method: 'HEAD',
          redirect: 'follow',
          signal: AbortSignal.timeout(20_000),
        });
        const type = (response.headers.get('content-type') || '').toLowerCase();
        if (response.status === 200 && type.startsWith('image/jpeg')) {
          lastError = '';
          break;
        }
        lastError = `HTTP ${response.status} (${type || 'sem content-type'})`;
      } catch (error) {
        lastError = error.message;
      }

      if (attempt < attempts) await sleep(intervalMs);
    }

    if (lastError) {
      throw new Error(`URL pública indisponível: ${slide.imageUrl} — ${lastError}`);
    }
  }

  console.log(`✓ ${plan.slides.length} URL(s) pública(s) responderam 200 image/jpeg.`);
}

async function run(args) {
  if (args.campaign && !findCampaign(readCampaigns(PROJECT_ROOT), args.campaign)) {
    throw new Error(`--campaign ${args.campaign} não existe em src/data/sponsored-campaigns.json.`);
  }

  const plan = await loadPublishPlan({
    dir: path.resolve(PROJECT_ROOT, args.dir),
    kind: args.kind,
    baseUrl: args.baseUrl,
    siteUrl: process.env.SITE_URL || '',
  });

  const statePath = path.resolve(PROJECT_ROOT, args.stateFile);
  const existing = readState(statePath)[plan.key];
  const baseReport = { key: plan.key, kind: plan.kind, referenceDate: plan.referenceDate };

  console.log(
    `Carrossel: ${plan.kind} · ${plan.referenceDate} · ${plan.slides.length} slides · legenda ${plan.caption.length} car.`,
  );
  for (const slide of plan.slides) {
    console.log(
      `  ${String(slide.index).padStart(2, '0')}. ${slide.file} (${slide.width}x${slide.height}, ${Math.round(slide.bytes / 1024)} KB)`,
    );
  }
  console.log(`  imagens: ${plan.baseUrl}`);

  if (args.mode === 'dry-run') {
    if (existing) {
      console.log(`↷ Já publicado (${existing.mediaId || 'sem mediaId'}); nada a fazer.`);
      writeReport(args, { ...baseReport, status: 'skip', reason: 'already-published' });
      return EXIT_SKIP;
    }

    if (isStale(plan)) {
      console.warn(
        `⚠️ Janela vencida para hoje (${todayInMaceio()}); um publish real seria ignorado.`,
      );
    }
    if (!args.skipUrlCheck) await checkPublicUrls(plan, { attempts: 1 });

    console.log('✓ Validação local ok.');
    writeReport(args, { ...baseReport, status: 'validated' });
    return EXIT_OK;
  }

  // --stage e --approve escrevem na API.
  if (!publishEnabled()) {
    console.log('↷ Publicação desativada (IG_PUBLISH_ENABLED≠true); nada foi feito.');
    writeReport(args, { ...baseReport, status: 'skip', reason: 'disabled' });
    return EXIT_SKIP;
  }

  if (existing) {
    console.log(`↷ Já publicado (${existing.mediaId || 'sem mediaId'}); nada a fazer.`);
    writeReport(args, { ...baseReport, status: 'skip', reason: 'already-published' });
    return EXIT_SKIP;
  }

  if (isStale(plan)) {
    console.log(
      `↷ Janela vencida (hoje em Maceió: ${todayInMaceio()}); não vou publicar.`,
    );
    writeReport(args, { ...baseReport, status: 'skip', reason: 'stale' });
    return EXIT_SKIP;
  }

  const token = requireEnv('IG_ACCESS_TOKEN');
  const userId = requireEnv('IG_USER_ID');
  const version = process.env.IG_API_VERSION?.trim() || 'v27.0';

  if (!args.skipUrlCheck) {
    await checkPublicUrls(plan, { attempts: URL_CHECK_ATTEMPTS });
  }

  // Se um publish anterior funcionou mas o estado não foi gravado, a mídia
  // recente com a mesma legenda evita publicar de novo.
  const recent = await listRecentMedia({ userId, token, version, limit: 10, retries: 2 });
  const duplicate = findDuplicateMedia({ plan, recentMedia: recent });

  if (duplicate) {
    if (args.mode === 'approve') {
      const entry = stateEntryFor({
        plan,
        mediaId: duplicate.id,
        permalink: duplicate.permalink || '',
        publishedAt: duplicate.timestamp || new Date().toISOString(),
        recovered: true,
        campaignId: args.campaign,
      });
      upsertStateEntry(statePath, entry);
      console.log(
        `↷ Já existe post com esta legenda (media ${duplicate.id}); estado registrado sem publicar de novo.`,
      );
      writeReport(args, {
        ...baseReport,
        status: 'duplicate-recorded',
        reason: 'duplicate',
        mediaId: String(duplicate.id),
        permalink: duplicate.permalink || '',
        stateEntry: entry,
      });
      return EXIT_SKIP;
    }

    console.log(`↷ Já existe post com esta legenda (media ${duplicate.id}); nada a fazer.`);
    writeReport(args, { ...baseReport, status: 'skip', reason: 'duplicate' });
    return EXIT_SKIP;
  }

  const children = [];
  for (const [index, slide] of plan.slides.entries()) {
    console.log(`\n[${index + 1}/${plan.slides.length}] Container filho: ${slide.file}`);
    const childId = await createCarouselItem({
      userId,
      token,
      version,
      imageUrl: slide.imageUrl,
      altText: slide.alt,
      retries: 2,
    });
    const status = await waitForContainer({ containerId: childId, token, version, sleep });
    console.log(`  ✓ ${childId} (${status})`);
    children.push(childId);
  }

  const containerId = await createCarouselContainer({
    userId,
    token,
    version,
    children,
    caption: plan.caption,
    retries: 2,
  });
  const containerStatus = await waitForContainer({ containerId, token, version, sleep });
  console.log(`\n✓ Container do carrossel: ${containerId} (${containerStatus})`);

  if (args.mode === 'stage') {
    console.log('Stage concluído: nada foi publicado; os containers expiram em 24 h.');
    writeReport(args, {
      ...baseReport,
      status: 'staged',
      containerId,
      children,
    });
    return EXIT_OK;
  }

  let published;
  let recoveredAfterError = false;

  try {
    published = await publishContainer({ userId, token, version, creationId: containerId });
  } catch (error) {
    console.warn(`⚠️ media_publish falhou: ${error.message}`);
    // A chamada pode ter publicado mesmo com erro/timeout na resposta.
    const recentAfter = await listRecentMedia({
      userId,
      token,
      version,
      limit: 10,
      retries: 2,
    }).catch(() => []);
    const already = findDuplicateMedia({ plan, recentMedia: recentAfter });

    if (already?.id) {
      published = { mediaId: String(already.id) };
      recoveredAfterError = true;
      console.warn(`  ↳ A mídia ${already.id} já existe; tratando como publicada.`);
    } else {
      throw error;
    }
  }

  const mediaId = published.mediaId;
  let permalink = '';
  try {
    permalink = await getMediaPermalink({ mediaId, token, version, retries: 2 });
  } catch (error) {
    console.warn(`⚠️ Não foi possível obter o permalink: ${error.message}`);
  }

  const entry = stateEntryFor({
    plan,
    mediaId,
    permalink,
    publishedAt: new Date().toISOString(),
    recovered: recoveredAfterError,
    campaignId: args.campaign,
  });
  upsertStateEntry(statePath, entry);

  console.log(
    `\n✓ Publicado no Instagram! mediaId=${mediaId}${permalink ? ` · ${permalink}` : ''}`,
  );
  writeReport(args, {
    ...baseReport,
    status: 'published',
    mediaId,
    permalink,
    stateEntry: entry,
  });
  return EXIT_OK;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  process.exitCode = await run(args);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`\n✖ ${error.message}\n`);
    process.exitCode = EXIT_ERROR;
  });
}
