/**
 * Cliente mínimo para executar Actors da Apify.
 *
 * Usa o endpoint síncrono (run-sync-get-dataset-items) e, caso ele estoure
 * o timeout de 300s ou retorne um erro transitório, cai para o fluxo
 * assíncrono (start run -> poll -> dataset items).
 */

const APIFY_BASE = 'https://api.apify.com/v2';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function authHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

function isTransientError(error) {
  if (!error) return false;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true;
  if (error.status === 408 || error.status === 502 || error.status === 504) return true;
  return /timeout|timed out|aborted/i.test(error.message || '');
}

async function runSync({ token, actorId, input, timeoutMs }) {
  const res = await fetch(`${APIFY_BASE}/acts/${actorId}/run-sync-get-dataset-items`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const error = new Error(`Apify HTTP ${res.status}: ${body.slice(0, 500)}`);
    error.status = res.status;
    throw error;
  }

  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

async function runAsync({ token, actorId, input, maxWaitMs }) {
  const startRes = await fetch(`${APIFY_BASE}/acts/${actorId}/runs`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(input),
  });

  if (!startRes.ok) {
    const body = await startRes.text().catch(() => '');
    throw new Error(`Apify (start run) HTTP ${startRes.status}: ${body.slice(0, 500)}`);
  }

  const startData = await startRes.json();
  const runId = startData?.data?.id;
  const datasetId = startData?.data?.defaultDatasetId;

  if (!runId || !datasetId) {
    throw new Error('Apify (start run): resposta sem runId/datasetId.');
  }

  const deadline = Date.now() + maxWaitMs;

  while (Date.now() < deadline) {
    await sleep(5000);

    const statusRes = await fetch(`${APIFY_BASE}/actor-runs/${runId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!statusRes.ok) {
      const body = await statusRes.text().catch(() => '');
      throw new Error(`Apify (status) HTTP ${statusRes.status}: ${body.slice(0, 500)}`);
    }

    const statusData = await statusRes.json();
    const status = statusData?.data?.status;

    if (status === 'SUCCEEDED') {
      const itemsRes = await fetch(`${APIFY_BASE}/datasets/${datasetId}/items?clean=true`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!itemsRes.ok) {
        const body = await itemsRes.text().catch(() => '');
        throw new Error(`Apify (dataset) HTTP ${itemsRes.status}: ${body.slice(0, 500)}`);
      }

      const items = await itemsRes.json();
      return Array.isArray(items) ? items : [];
    }

    if (['FAILED', 'ABORTED', 'TIMED-OUT', 'TIMING-OUT'].includes(status)) {
      throw new Error(`Apify run ${runId} terminou com status ${status}.`);
    }
  }

  throw new Error(`Apify run ${runId} não terminou em ${Math.round(maxWaitMs / 1000)}s.`);
}

/**
 * Executa um Actor e retorna os itens do dataset.
 */
export async function runActor({ token, actorId, input, timeoutMs = 300_000, maxWaitMs = 600_000 }) {
  if (!token) {
    throw new Error('APIFY_TOKEN não definido.');
  }

  try {
    return await runSync({ token, actorId, input, timeoutMs });
  } catch (error) {
    if (!isTransientError(error)) throw error;

    console.warn(`  ⚠️ Apify sync falhou (${error.message}). Tentando execução assíncrona...`);
    return runAsync({ token, actorId, input, maxWaitMs });
  }
}
