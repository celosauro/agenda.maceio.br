/**
 * Planeja a rodada de coleta sem chamar a Apify: diz se há rodada a fazer,
 * quais perfis entram e desde quando buscar.
 *
 * Uso:
 *   node scripts/ingest/plan-round.mjs --origin manual
 *   node scripts/ingest/plan-round.mjs --origin trigger --out plano.json --github-output
 *
 * O uso da Apify vem de APIFY_USAGE_USD, APIFY_LIMIT_USD e APIFY_CYCLE_END,
 * que o workflow preenche com a saída de apify-budget-check.mjs. O orçamento do
 * ciclo vem de APIFY_CYCLE_BUDGET_USD.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { loadLocalEnv, PROJECT_ROOT } from '../lib/env.js';
import { chunkArray, resolveChunkSize } from '../lib/chunk.js';
import {
  activeProfiles,
  groupByWindow,
  localDay,
  planQuota,
  profileActivity,
  resolveRound,
  selectFrequent,
  selectPriority,
  selectRoundProfiles,
} from '../lib/collection-plan.mjs';
import { normalizeState } from '../lib/collection-state.mjs';
import { resolveCollectionWindow, windowToDate } from '../lib/collection-window.js';
import { loadJson, saveJson } from '../lib/normalize.js';

const INGEST_DIR = path.join(PROJECT_ROOT, 'scripts', 'ingest');
const DATA_DIR = path.join(PROJECT_ROOT, 'src', 'data');
const ORIGINS = ['manual', 'trigger', 'schedule'];
const NO_CHANGES = { entered: [], left: [], leftOut: [] };

function planDay({ profiles, cache, events, state, now, budget }) {
  const { quotaUsd, maxFrequent, maxPriority, rounds, overBudget } = planQuota({
    ...budget,
    now,
    ...profileActivity({ profiles, cache, events, now }),
  });
  const { selected, leftOut } = selectPriority({ profiles, cache, events, now, maxPriority });
  const priority = selected.map((entry) => entry.username);
  const frequent = selectFrequent({ profiles, cache, events, now, priority, maxFrequent });
  const previous = state.dayPlan?.priority || [];

  return {
    dayPlan: { date: localDay(now), rounds, priority, frequent, quotaUsd, overBudget },
    priorityChanges: {
      entered: selected.filter((entry) => !previous.includes(entry.username)),
      left: previous.filter((username) => !priority.includes(username)),
      leftOut,
    },
  };
}

export function buildRoundPlan({
  profiles,
  cache,
  events,
  state,
  now,
  origin,
  budget,
  since = null,
  size,
}) {
  if (since && origin !== 'manual') {
    throw new Error('--since só pode ser usado em coletas manuais.');
  }
  const manualSince = since
    ? windowToDate(resolveCollectionWindow({ since }), now).toISOString()
    : null;

  const round = resolveRound({ state, now, origin });
  if (!round && origin !== 'manual') {
    return { shouldRun: false, round: null, dayPlan: null, chunks: [], priorityChanges: NO_CHANGES };
  }

  const { dayPlan, priorityChanges } =
    state.dayPlan?.date === localDay(now)
      ? { dayPlan: state.dayPlan, priorityChanges: NO_CHANGES }
      : planDay({ profiles, cache, events, state, now, budget });

  const chunks = manualSince
    ? chunkArray(activeProfiles(profiles).map((profile) => profile.username), resolveChunkSize(size))
        .map((usernames) => ({ profiles: usernames, since: manualSince, limit: 5 }))
    : groupByWindow({
        usernames: selectRoundProfiles({ profiles, state, dayPlan, now }),
        state,
        now,
        size: resolveChunkSize(size),
      });

  // Vão todos no primeiro lote; se ele falhar, continuam no estado.
  const retry = Object.keys(state.retries);
  chunks.forEach((chunk, index) => {
    chunk.retry = index === 0 ? retry : [];
  });

  return { shouldRun: chunks.length > 0, round, dayPlan, chunks, priorityChanges };
}

function parseArgs(argv) {
  const args = { origin: 'manual', since: null, out: null, githubOutput: false };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--origin') args.origin = argv[++i];
    else if (arg === '--since') args.since = argv[++i] || null;
    else if (arg === '--out') args.out = argv[++i];
    else if (arg === '--github-output') args.githubOutput = true;
    else throw new Error(`Argumento desconhecido: ${arg}`);
  }

  if (!ORIGINS.includes(args.origin)) {
    throw new Error(`Origem inválida: "${args.origin}". Use ${ORIGINS.join(', ')}.`);
  }
  return args;
}

/** Número da variável de ambiente; vazio ou inválido vira NaN (desconhecido). */
function envNumber(name) {
  const raw = process.env[name];
  return raw ? Number(raw) : NaN;
}

function main() {
  loadLocalEnv();
  const args = parseArgs(process.argv.slice(2));
  const stopRatio = envNumber('APIFY_BUDGET_STOP_RATIO');

  const plan = buildRoundPlan({
    profiles: loadJson(path.join(INGEST_DIR, 'instagram-profiles.json'), {}).profiles || [],
    cache: loadJson(path.join(DATA_DIR, 'instagram-cache.json'), {}),
    events: loadJson(path.join(DATA_DIR, 'instagram-events.json'), []),
    state: normalizeState(loadJson(path.join(INGEST_DIR, 'collection-state.json'), null)),
    now: new Date(),
    origin: args.origin,
    since: args.since,
    size: process.env.APIFY_PROFILE_CHUNK_SIZE,
    budget: {
      usageUsd: envNumber('APIFY_USAGE_USD'),
      limitUsd: envNumber('APIFY_LIMIT_USD'),
      cycleEnd: process.env.APIFY_CYCLE_END || null,
      cycleBudgetUsd: envNumber('APIFY_CYCLE_BUDGET_USD'),
      stopRatio: stopRatio > 0 && stopRatio <= 1 ? stopRatio : undefined,
    },
  });

  if (args.out) saveJson(path.resolve(args.out), plan);
  if (args.githubOutput && process.env.GITHUB_OUTPUT) {
    // Só os números dos lotes: o GitHub descarta uma saída com chaves, porque
    // elas aparecem no JSON das credenciais. O conteúdo vai no arquivo do plano.
    const indexes = JSON.stringify(plan.chunks.map((_, index) => index));
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `should_run=${plan.shouldRun}\nchunk_indexes=${indexes}\n`,
      'utf-8',
    );
  }

  if (!plan.shouldRun) {
    console.log('⏭️  Nenhuma rodada devida agora; a Apify não será chamada.');
    return;
  }
  console.log(JSON.stringify(plan, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`❌ Erro ao planejar a rodada: ${error.message}`);
    process.exit(1);
  }
}
