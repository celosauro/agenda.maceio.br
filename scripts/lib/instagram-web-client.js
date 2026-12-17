/**
 * Cliente builtin para a API web do Instagram (PoC sem Apify).
 *
 * Usa o endpoint `web_profile_info` com o cookie `sessionid` de uma conta
 * dedicada. O endpoint devolve o usuário e os ~12 posts mais recentes do feed;
 * o filtro de janela e o limite por perfil ficam a cargo do chamador.
 *
 * Estratégia de segurança:
 * - requisições sequenciais com jitter entre perfis (evita rajadas);
 * - backoff exponencial em 429/erros de rede;
 * - login wall/checkpoint é erro FATAL: insistir com sessão inválida aumenta o
 *   risco de bloqueio da conta dedicada;
 * - perfil privado/inexistente não derruba o lote.
 *
 * Este módulo não grava nada em disco; a PoC orquestra e persiste no sandbox.
 */

export const IG_APP_ID = '936619743392459';
export const WEB_PROFILE_INFO_URL = 'https://www.instagram.com/api/v1/users/web_profile_info/';
export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_REQUEST_DELAY_RANGE_MS = [5_000, 15_000];
export const DEFAULT_RETRY_DELAYS_MS = [15_000, 45_000, 120_000];

export const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36';

const SESSION_HELP =
  'Renove o INSTAGRAM_SESSION_ID: entre na conta dedicada pelo navegador, ' +
  'abra DevTools → Application → Cookies → https://www.instagram.com e copie ' +
  'o valor de "sessionid" para o .env. Guia: docs/INSTAGRAM_BUILTIN_POC.md.';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Cabeçalhos de uma requisição do web app autenticado.
 */
export function buildRequestHeaders(sessionId) {
  return {
    'User-Agent': USER_AGENT,
    'x-ig-app-id': IG_APP_ID,
    'x-requested-with': 'XMLHttpRequest',
    Accept: '*/*',
    'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
    Referer: 'https://www.instagram.com/',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin',
    Cookie: `sessionid=${sessionId}`,
  };
}

export function buildProfileInfoUrl(username) {
  const params = new URLSearchParams({ username });
  return `${WEB_PROFILE_INFO_URL}?${params.toString()}`;
}

/**
 * Sessão inválida/expirada ou desafio anti-bot. Fatal: não retentar.
 */
export function isSessionError(error) {
  return Boolean(error?.sessionInvalid);
}

export function isRateLimitError(error) {
  return error?.status === 429;
}

export function isTransientError(error) {
  if (!error) return false;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true;
  if ([408, 500, 502, 503, 504].includes(error.status)) return true;
  return /fetch failed|network|socket|ECONNRESET|ETIMEDOUT/i.test(error.message || '');
}

function sessionError(detail) {
  const error = new Error(
    `Instagram: sessão inválida ou desafio anti-bot (${detail}). ${SESSION_HELP}`,
  );
  error.sessionInvalid = true;
  return error;
}

/**
 * Classifica uma resposta HTTP não-OK do endpoint web.
 */
export function classifyHttpError(status, bodySnippet = '') {
  const snippet = String(bodySnippet).slice(0, 300);

  if ([401, 403].includes(status)) {
    return sessionError(`HTTP ${status}`);
  }

  // 400 com "login" no corpo é o login wall disfarçado do web_profile_info.
  if (status === 400 && /login|checkpoint|challenge/i.test(snippet)) {
    return sessionError(`HTTP ${status}: ${snippet}`);
  }

  const error = new Error(`Instagram HTTP ${status}${snippet ? `: ${snippet}` : ''}`);
  error.status = status;
  return error;
}

/**
 * Resposta 200 que não é JSON (HTML de login/checkpoint) também é fatal.
 */
function parseJsonBody(text, contentType = '') {
  if (/text\/html/i.test(contentType) || /^\s*</.test(text)) {
    throw sessionError('resposta HTML (login wall/checkpoint)');
  }

  try {
    return JSON.parse(text);
  } catch {
    throw sessionError('corpo não-JSON inesperado');
  }
}

/**
 * Um request com retry/backoff para erros transitórios e 429.
 * Erros de sessão são propagados imediatamente.
 */
export async function fetchProfileJson(username, {
  sessionId,
  fetchImpl = fetch,
  sleepFn = sleep,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
} = {}) {
  if (!sessionId) {
    throw sessionError('INSTAGRAM_SESSION_ID não definido');
  }

  const url = buildProfileInfoUrl(username);
  let attempt = 0;

  while (true) {
    let payload;

    try {
      const res = await fetchImpl(url, {
        headers: buildRequestHeaders(sessionId),
        signal: AbortSignal.timeout(timeoutMs),
      });

      const text = await res.text();

      if (!res.ok) {
        throw classifyHttpError(res.status, text);
      }

      payload = parseJsonBody(text, res.headers.get('content-type') || '');
    } catch (error) {
      if (isSessionError(error)) throw error;

      const retriable = isRateLimitError(error) || isTransientError(error);
      if (!retriable || attempt >= retryDelaysMs.length) throw error;

      const delay = retryDelaysMs[attempt];
      attempt += 1;
      console.warn(
        `  ⏳ @${username}: ${error.message}. ` +
          `Nova tentativa em ${Math.round(delay / 1000)}s (${attempt}/${retryDelaysMs.length})...`,
      );
      await sleepFn(delay);
      continue;
    }

    if (payload?.status && payload.status !== 'ok') {
      // {"status": "fail", "message": "login_required"} etc.
      throw sessionError(`status "${payload.status}" (${payload.message || 'sem mensagem'})`);
    }

    return payload;
  }
}

/**
 * Sorteia o intervalo entre perfis dentro da faixa configurada.
 */
export function nextRequestDelayMs(range = DEFAULT_REQUEST_DELAY_RANGE_MS, randomFn = Math.random) {
  const [min, max] = range;
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return Math.max(0, min || 0);
  return Math.round(min + randomFn() * (max - min));
}

/**
 * Busca o usuário (com os posts recentes) de cada perfil, sequencialmente e
 * com jitter. Um perfil com erro não derruba o lote — exceto erro de sessão,
 * que interrompe tudo para não arriscar a conta dedicada.
 *
 * Retorna `{ usersByUsername, errors }`; perfis privados/inexistentes entram
 * em `errors` com `notFound: true` e são apenas avisados pelo chamador.
 */
export async function fetchProfiles(usernames, {
  sessionId,
  fetchImpl = fetch,
  sleepFn = sleep,
  delayRangeMs = DEFAULT_REQUEST_DELAY_RANGE_MS,
  randomFn = Math.random,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
} = {}) {
  const usersByUsername = {};
  const errors = {};

  for (let i = 0; i < usernames.length; i += 1) {
    const username = usernames[i];

    if (i > 0) {
      await sleepFn(nextRequestDelayMs(delayRangeMs, randomFn));
    }

    try {
      const payload = await fetchProfileJson(username, {
        sessionId,
        fetchImpl,
        sleepFn,
        timeoutMs,
        retryDelaysMs,
      });

      const user = payload?.data?.user || null;
      if (!user) {
        errors[username] = { message: 'resposta sem data.user', notFound: true };
        console.warn(`  ⚠️ @${username}: resposta sem data.user (perfil privado/inexistente?).`);
        continue;
      }

      usersByUsername[username] = user;
    } catch (error) {
      if (isSessionError(error)) throw error;

      errors[username] = { message: error.message, status: error.status ?? null };
      console.warn(`  ⚠️ @${username}: ${error.message}`);
    }
  }

  return { usersByUsername, errors };
}

/**
 * Health-check barato da sessão: um único request a um perfil conhecido.
 * Falha cedo, antes de percorrer a lista inteira com cookie inválido.
 */
export async function checkSession(username, options = {}) {
  const payload = await fetchProfileJson(username, {
    ...options,
    // Sem retry no health-check: sessão ruim deve falhar imediatamente.
    retryDelaysMs: [],
  });
  return Boolean(payload?.data?.user);
}
