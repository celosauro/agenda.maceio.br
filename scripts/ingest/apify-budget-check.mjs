/**
 * Guardrail de orçamento da Apify.
 *
 * Consulta GET /v2/users/me/limits e:
 * - avisa em 80% do limite mensal (padrão);
 * - bloqueia a coleta (should_fetch=false) em 90% (padrão).
 *
 * Nunca falha o workflow: erro de rede, token ou resposta inesperada vira
 * warning e a coleta segue (fail-open).
 *
 * Uso:
 *   node scripts/ingest/apify-budget-check.mjs
 *   node scripts/ingest/apify-budget-check.mjs --github-output
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { loadLocalEnv } from '../lib/env.js';

const APIFY_BASE = 'https://api.apify.com/v2';

export const DEFAULT_WARN_RATIO = 0.8;
export const DEFAULT_STOP_RATIO = 0.9;

/**
 * Classifica o uso atual sem fazer I/O. Exportado para os testes.
 */
export function evaluateBudget({
  usageUsd,
  limitUsd,
  warnRatio = DEFAULT_WARN_RATIO,
  stopRatio = DEFAULT_STOP_RATIO,
} = {}) {
  const usage = Number(usageUsd);
  const limit = Number(limitUsd);

  if (!Number.isFinite(usage) || !Number.isFinite(limit) || limit <= 0) {
    return { known: false, ratio: null, level: 'unknown', shouldFetch: true };
  }

  const ratio = usage / limit;
  const shouldFetch = ratio < stopRatio;
  const level = ratio >= stopRatio ? 'stop' : ratio >= warnRatio ? 'warn' : 'ok';

  return { known: true, ratio, level, shouldFetch };
}

function resolveRatio(name, fallback) {
  const raw = process.env[name];
  if (!raw) return fallback;

  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0 || value > 1) {
    console.warn(`⚠️ ${name} inválido ("${raw}"); usando ${fallback}.`);
    return fallback;
  }

  return value;
}

function writeGithubOutput(values) {
  const file = process.env.GITHUB_OUTPUT;
  if (!file) return;

  const lines = Object.entries(values)
    .filter(([, value]) => value !== null && value !== undefined)
    .map(([key, value]) => `${key}=${String(value).replace(/[\r\n]+/g, ' ')}`);

  fs.appendFileSync(file, `${lines.join('\n')}\n`, 'utf-8');
}

function writeStepSummary({ usageUsd, limitUsd, ratio, cycleEndAt, level }) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;

  if (ratio === null) {
    fs.appendFileSync(
      file,
      '### Apify\n\n- Limite mensal não informado; guardrail ignorado.\n\n',
      'utf-8',
    );
    return;
  }

  const pct = (ratio * 100).toFixed(1);
  const status =
    level === 'stop' ? '⛔ coleta pausada' : level === 'warn' ? '⚠️ atenção' : '✅ ok';

  fs.appendFileSync(
    file,
    [
      '### Apify',
      '',
      `- Uso no ciclo: **US$ ${usageUsd.toFixed(2)} / US$ ${limitUsd.toFixed(2)}** (${pct}%)`,
      `- Ciclo termina em: ${cycleEndAt || 'desconhecido'}`,
      `- Guardrail: ${status}`,
      '',
    ].join('\n'),
    'utf-8',
  );
}

async function main() {
  loadLocalEnv();

  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(`Uso: node scripts/ingest/apify-budget-check.mjs [--github-output]

Lê APIFY_TOKEN e consulta /users/me/limits.
Variáveis opcionais:
  APIFY_BUDGET_WARN_RATIO  padrão 0.8 (80%)
  APIFY_BUDGET_STOP_RATIO  padrão 0.9 (90%)`);
    return;
  }

  const githubOutput = process.argv.includes('--github-output');
  const warnRatio = resolveRatio('APIFY_BUDGET_WARN_RATIO', DEFAULT_WARN_RATIO);
  const stopRatio = resolveRatio('APIFY_BUDGET_STOP_RATIO', DEFAULT_STOP_RATIO);
  const token = process.env.APIFY_TOKEN;

  if (!token) {
    console.warn('⚠️ APIFY_TOKEN ausente; guardrail de orçamento ignorado.');
    if (githubOutput) writeGithubOutput({ should_fetch: 'true' });
    return;
  }

  try {
    const res = await fetch(`${APIFY_BASE}/users/me/limits`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const payload = await res.json();
    const data = payload?.data || {};
    const usageUsd = Number(data.current?.monthlyUsageUsd ?? 0);
    const limitUsd = Number(data.limits?.maxMonthlyUsageUsd ?? 0);
    const cycleEndAt = data.monthlyUsageCycle?.endAt || null;
    const result = evaluateBudget({ usageUsd, limitUsd, warnRatio, stopRatio });
    const pct = result.ratio === null ? '?' : (result.ratio * 100).toFixed(1);

    console.log(
      `💰 Apify: US$ ${usageUsd.toFixed(2)} de US$ ${limitUsd.toFixed(2)} (${pct}%)` +
        (cycleEndAt ? ` — ciclo até ${cycleEndAt}` : ''),
    );

    if (result.level === 'warn') {
      console.log(
        `::warning::Apify em ${pct}% do limite mensal. A coleta continua, ` +
          'mas o orçamento está acabando.',
      );
    } else if (result.level === 'stop') {
      console.log(
        `::warning::Apify em ${pct}% do limite mensal. Coleta pausada para ` +
          'não estourar o plano FREE; volta no próximo ciclo.',
      );
    } else if (!result.known) {
      console.log('::warning::Limite mensal da Apify não informado; seguindo com a coleta.');
    }

    writeStepSummary({ usageUsd, limitUsd, ...result, cycleEndAt });

    if (githubOutput) {
      writeGithubOutput({
        should_fetch: String(result.shouldFetch),
        usage_usd: usageUsd.toFixed(4),
        limit_usd: limitUsd.toFixed(4),
        usage_ratio: result.ratio === null ? '' : result.ratio.toFixed(4),
        cycle_end: cycleEndAt || '',
        level: result.level,
      });
    }
  } catch (error) {
    console.warn(
      `⚠️ Guardrail da Apify indisponível (${error.message}); seguindo com a coleta.`,
    );
    if (githubOutput) writeGithubOutput({ should_fetch: 'true' });
  }
}

function isMainModule() {
  return Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

if (isMainModule()) {
  main().catch((error) => {
    console.warn(`⚠️ Guardrail da Apify falhou (${error.message}); seguindo com a coleta.`);
  });
}
