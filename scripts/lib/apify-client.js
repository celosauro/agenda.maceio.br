/**
 * Cliente mínimo para executar Actors da Apify.
 *
 * Estratégia de custo:
 * - endpoint síncrono com timeout de 300s (a maioria dos lotes termina antes);
 * - fallback assíncrono sem duplicar runs: antes de iniciar um run novo,
 *   procura um run recente do mesmo actor com o mesmo input e reaproveita;
 * - `maxTotalChargeUsd` limita o gasto por run, mesmo em actors pay-per-event;
 * - erro 402 de memória simultânea é retentado; 402 de uso esgotado é fatal.
 */

const APIFY_BASE = 'https://api.apify.com/v2';
const POLL_INTERVAL_MS = 5_000;
const REUSABLE_RUN_MAX_AGE_MS = 10 * 60_000;

export const DEFAULT_MEMORY_MBYTES = 1024;
export const DEFAULT_SYNC_TIMEOUT_SECS = 300;
export const DEFAULT_RUN_TIMEOUT_SECS = 600;
// 25 perfis x 3 posts x US$ 0,0027 = US$ 0,2025. O teto de 0,25 cobre o lote
// inteiro com folga, mas impede um run descontrolado de gastar mais que isso.
export const DEFAULT_MAX_CHARGE_USD = 0.25;
export const MEMORY_RETRY_DELAYS_MS = [30_000, 60_000, 120_000];
export const TERMINAL_RUN_STATUSES = ['FAILED', 'ABORTED', 'TIMED-OUT', 'TIMING-OUT'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function envPositiveNumber(name) {
  const raw = process.env[name];
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

function authHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

function isTransientError(error) {
  if (!error) return false;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true;
  if ([408, 429, 502, 503, 504].includes(error.status)) return true;
  return /timeout|timed out|aborted|fetch failed|network/i.test(error.message || '');
}

/**
 * 402 de memória simultânea: a conta está no limite de GB em uso, mas o
 * faturamento está ok. Vale a pena esperar um run terminar e tentar de novo.
 */
export function isMemoryLimitError(error) {
  return (
    error?.type === 'actor-memory-limit-exceeded' ||
    /memory limit/i.test(error?.message || '')
  );
}

/**
 * 402 de uso esgotado/faturamento: repetir só gasta tempo. Também cobre
 * qualquer 402 que não seja o de memória (limite de runs concorrentes,
 * crédito mensal, fatura bloqueado).
 */
export function isUsageExhaustedError(error) {
  if (!error || isMemoryLimitError(error)) return false;
  if (error.type === 'usage-exhausted' || error.type === 'insufficient-usage') return true;
  return error.status === 402;
}

function usageExhaustedMessage(error) {
  return (
    'Apify: limite de uso da conta esgotado ou faturamento bloqueado (HTTP 402). ' +
    'A coleta foi interrompida sem novas tentativas. Confira o ciclo e o plano em ' +
    `https://console.apify.com/billing. Detalhe: ${error.message}`
  );
}

async function readApiError(res) {
  const body = await res.text().catch(() => '');
  let payload = null;

  try {
    payload = JSON.parse(body);
  } catch {
    // Corpo não-JSON: a mensagem abaixo usa o texto bruto.
  }

  const type = payload?.error?.type || null;
  const detail = payload?.error?.message || payload?.message || body;
  const error = new Error(
    `Apify HTTP ${res.status}${type ? ` (${type})` : ''}: ${String(detail).slice(0, 500)}`,
  );

  error.status = res.status;
  error.type = type;
  return error;
}

/**
 * Monta a query string usada tanto no endpoint síncrono quanto no assíncrono.
 */
export function buildRunQuery({
  memoryMbytes = DEFAULT_MEMORY_MBYTES,
  timeoutSecs,
  maxChargeUsd = DEFAULT_MAX_CHARGE_USD,
  maxItems = null,
} = {}) {
  const params = new URLSearchParams();
  params.set('memory', String(memoryMbytes));

  if (Number.isFinite(timeoutSecs) && timeoutSecs > 0) {
    params.set('timeout', String(Math.round(timeoutSecs)));
  }

  if (Number.isFinite(maxChargeUsd) && maxChargeUsd > 0) {
    params.set('maxTotalChargeUsd', String(maxChargeUsd));
  }

  if (Number.isFinite(maxItems) && maxItems > 0) {
    params.set('maxItems', String(Math.floor(maxItems)));
  }

  return params.toString();
}

/**
 * Teto defensivo de itens: resultsLimit é por perfil/URL. No actor de posts,
 * `username` com URLs de post e sem resultsLimit devolve um item por URL.
 */
export function defaultMaxItems(input = {}) {
  const limit = Number(input?.resultsLimit);
  const urls = Array.isArray(input?.directUrls) ? input.directUrls.length : 0;
  const usernames = Array.isArray(input?.username) ? input.username.length : 0;

  if (usernames > 0) {
    return usernames * (Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 1);
  }

  if (!Number.isFinite(limit) || limit < 1 || urls < 1) return null;
  return Math.floor(limit) * urls;
}

/**
 * Assinatura dos campos que determinam o resultado do run. Ignora opções que
 * o actor adiciona sozinho (searchType, addParentData) e a ordem das URLs.
 */
function runSignature(input = {}) {
  const urls = Array.isArray(input?.directUrls) ? [...input.directUrls].sort() : [];

  return JSON.stringify({
    urls,
    resultsType: input?.resultsType || null,
    resultsLimit: input?.resultsLimit ?? null,
    onlyPostsNewerThan: input?.onlyPostsNewerThan ?? null,
    usernames: Array.isArray(input?.username) ? [...input.username].sort() : [],
    skipPinnedPosts: input?.skipPinnedPosts ?? null,
    dataDetailLevel: input?.dataDetailLevel ?? null,
  });
}

async function fetchDatasetItems({ token, datasetId, fetchImpl }) {
  const res = await fetchImpl(`${APIFY_BASE}/datasets/${datasetId}/items?clean=true`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) throw await readApiError(res);

  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

async function fetchRunInput({ token, run, fetchImpl }) {
  if (!run?.defaultKeyValueStoreId) return null;

  const res = await fetchImpl(
    `${APIFY_BASE}/key-value-stores/${run.defaultKeyValueStoreId}/records/INPUT`,
    { headers: { Authorization: `Bearer ${token}` } },
  );

  if (!res.ok) return null;
  return res.json().catch(() => null);
}

/**
 * Procura um run recente do mesmo actor cujo input bata com o lote atual.
 * Isso evita pagar duas vezes quando o endpoint síncrono estoura o timeout
 * mas o run já terminou (ou ainda está em andamento).
 */
async function findReusableRun({ token, actorId, input, fetchImpl, now = Date.now() }) {
  const res = await fetchImpl(`${APIFY_BASE}/acts/${actorId}/runs?desc=true&limit=10`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) return null;

  const data = await res.json().catch(() => null);
  const runs = Array.isArray(data?.data?.items) ? data.data.items : [];
  const signature = runSignature(input);

  for (const run of runs) {
    if (!run?.id || !run?.defaultDatasetId) continue;
    if (!['READY', 'RUNNING', 'SUCCEEDED'].includes(run.status)) continue;

    const startedAt = Date.parse(run.startedAt || run.createdAt || '');
    if (!Number.isFinite(startedAt) || now - startedAt > REUSABLE_RUN_MAX_AGE_MS) continue;

    const runInput = await fetchRunInput({ token, run, fetchImpl });
    if (!runInput || runSignature(runInput) !== signature) continue;

    return run;
  }

  return null;
}

async function runSync({
  token,
  actorId,
  input,
  timeoutMs,
  memoryMbytes,
  syncTimeoutSecs,
  maxChargeUsd,
  maxItems,
  fetchImpl,
}) {
  const query = buildRunQuery({
    memoryMbytes,
    timeoutSecs: syncTimeoutSecs,
    maxChargeUsd,
    maxItems,
  });

  const res = await fetchImpl(
    `${APIFY_BASE}/acts/${actorId}/run-sync-get-dataset-items?${query}`,
    {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(timeoutMs),
    },
  );

  if (!res.ok) throw await readApiError(res);

  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

async function pollRun({ token, run, maxWaitMs, fetchImpl, sleepFn }) {
  const runId = run?.id;
  let datasetId = run?.defaultDatasetId;

  if (!runId || !datasetId) {
    throw new Error('Apify (run): resposta sem runId/datasetId.');
  }

  const deadline = Date.now() + maxWaitMs;

  while (Date.now() < deadline) {
    await sleepFn(POLL_INTERVAL_MS);

    const res = await fetchImpl(`${APIFY_BASE}/actor-runs/${runId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) throw await readApiError(res);

    const data = await res.json();
    const status = data?.data?.status;
    datasetId = data?.data?.defaultDatasetId || datasetId;

    if (status === 'SUCCEEDED') {
      return fetchDatasetItems({ token, datasetId, fetchImpl });
    }

    if (TERMINAL_RUN_STATUSES.includes(status)) {
      const error = new Error(`Apify run ${runId} terminou com status ${status}.`);
      error.runFailed = true;
      throw error;
    }
  }

  const error = new Error(
    `Apify run ${runId} não terminou em ${Math.round(maxWaitMs / 1000)}s.`,
  );
  // Ainda pode estar rodando: NÃO iniciar outro run (duplicaria a cobrança).
  error.runPending = true;
  throw error;
}

async function runAsync({
  token,
  actorId,
  input,
  maxWaitMs,
  memoryMbytes,
  runTimeoutSecs,
  maxChargeUsd,
  maxItems,
  fetchImpl,
  sleepFn,
}) {
  const query = buildRunQuery({
    memoryMbytes,
    timeoutSecs: runTimeoutSecs,
    maxChargeUsd,
    maxItems,
  });

  const startRes = await fetchImpl(`${APIFY_BASE}/acts/${actorId}/runs?${query}`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(input),
  });

  if (!startRes.ok) throw await readApiError(startRes);

  const startData = await startRes.json();
  const run = startData?.data;

  if (!run?.id || !run?.defaultDatasetId) {
    throw new Error('Apify (start run): resposta sem runId/datasetId.');
  }

  console.log(`   ↳ Apify run ${run.id} iniciado; aguardando conclusão...`);
  return pollRun({ token, run, maxWaitMs, fetchImpl, sleepFn });
}

async function runWithFallback(options) {
  try {
    return await runSync(options);
  } catch (error) {
    if (isUsageExhaustedError(error) || isMemoryLimitError(error)) throw error;
    if (!isTransientError(error)) throw error;

    console.warn(
      `  ⚠️ Apify sync falhou (${error.message}). ` +
        'Procurando um run recente do mesmo lote para reaproveitar...',
    );

    const reusable = await findReusableRun({
      token: options.token,
      actorId: options.actorId,
      input: options.input,
      fetchImpl: options.fetchImpl,
    }).catch(() => null);

    if (reusable) {
      console.warn(`  ♻️ Reaproveitando run ${reusable.id} (${reusable.status}).`);

      if (reusable.status === 'SUCCEEDED') {
        return fetchDatasetItems({
          token: options.token,
          datasetId: reusable.defaultDatasetId,
          fetchImpl: options.fetchImpl,
        });
      }

      try {
        return await pollRun({
          token: options.token,
          run: reusable,
          maxWaitMs: options.maxWaitMs,
          fetchImpl: options.fetchImpl,
          sleepFn: options.sleepFn,
        });
      } catch (pollError) {
        if (!pollError.runFailed) throw pollError;

        console.warn(
          `  ⚠️ Run reaproveitado ${reusable.id} não concluiu ` +
            `(${pollError.message}). Iniciando um novo run assíncrono...`,
        );
      }
    } else {
      console.warn('  ↪ Nenhum run reaproveitável; iniciando execução assíncrona...');
    }

    return runAsync(options);
  }
}

/**
 * Executa um Actor e retorna os itens do dataset.
 */
export async function runActor({
  token,
  actorId,
  input,
  timeoutMs = 300_000,
  maxWaitMs = 600_000,
  memoryMbytes = DEFAULT_MEMORY_MBYTES,
  syncTimeoutSecs = DEFAULT_SYNC_TIMEOUT_SECS,
  runTimeoutSecs = DEFAULT_RUN_TIMEOUT_SECS,
  maxChargeUsd = envPositiveNumber('APIFY_MAX_CHARGE_USD') ?? DEFAULT_MAX_CHARGE_USD,
  maxItems = defaultMaxItems(input),
  retryDelaysMs = MEMORY_RETRY_DELAYS_MS,
  fetchImpl = fetch,
  sleepFn = sleep,
}) {
  if (!token) {
    throw new Error('APIFY_TOKEN não definido.');
  }

  const baseOptions = {
    token,
    actorId,
    input,
    timeoutMs,
    maxWaitMs,
    memoryMbytes,
    syncTimeoutSecs,
    runTimeoutSecs,
    maxChargeUsd,
    maxItems,
    fetchImpl,
    sleepFn,
  };

  let attempt = 0;

  while (true) {
    try {
      return await runWithFallback(baseOptions);
    } catch (error) {
      if (isUsageExhaustedError(error)) {
        const fatal = new Error(usageExhaustedMessage(error));
        fatal.status = error.status;
        fatal.type = error.type;
        fatal.fatal = true;
        fatal.cause = error;
        throw fatal;
      }

      if (isMemoryLimitError(error) && attempt < retryDelaysMs.length) {
        const delay = retryDelaysMs[attempt];
        attempt += 1;
        const seconds = Math.max(1, Math.round(delay / 1000));

        console.warn(
          `  ⏳ Apify: memória simultânea esgotada. ` +
            `Nova tentativa em ${seconds}s (${attempt}/${retryDelaysMs.length})...`,
        );

        await sleepFn(delay);
        continue;
      }

      throw error;
    }
  }
}
