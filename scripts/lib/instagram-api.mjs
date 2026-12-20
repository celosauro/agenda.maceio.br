/**
 * Cliente mínimo da Instagram API (Instagram Login) para publicar carrosséis.
 *
 * Fluxo de publicação (4 chamadas + polling):
 * 1. createCarouselItem       — container filho (image_url + alt_text + is_carousel_item);
 * 2. waitForContainer         — GET ?fields=status_code até FINISHED;
 * 3. createCarouselContainer  — container CAROUSEL com children + caption;
 * 4. publishContainer         — POST media_publish (nunca repetido automaticamente).
 *
 * O token vai somente no header Authorization (nunca em URL nem em mensagem de
 * erro). Todas as funções aceitam `fetchImpl` e `sleep` para teste.
 */

export const DEFAULT_API_VERSION = 'v27.0';

const GRAPH_BASE = 'https://graph.instagram.com';
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class InstagramApiError extends Error {
  constructor(
    message,
    { status = 0, code = null, subcode = null, fbtraceId = '', body = null, retriable = false } = {},
  ) {
    super(message);
    this.name = 'InstagramApiError';
    this.status = status;
    this.code = code;
    this.subcode = subcode;
    this.fbtraceId = fbtraceId;
    this.body = body;
    this.retriable = retriable;
  }
}

function requestContext(ctx = {}) {
  const out = {};
  for (const key of ['token', 'version', 'fetchImpl', 'retries', 'retryDelayMs', 'sleep', 'timeoutMs']) {
    if (ctx[key] !== undefined) out[key] = ctx[key];
  }
  return out;
}

async function request({
  method = 'GET',
  route,
  token,
  version = DEFAULT_API_VERSION,
  body,
  fetchImpl = fetch,
  retries = 0,
  retryDelayMs = 1500,
  sleep = defaultSleep,
  timeoutMs = 30_000,
}) {
  const url = `${GRAPH_BASE}/${version || DEFAULT_API_VERSION}/${route}`;
  let attempt = 0;

  for (;;) {
    attempt += 1;

    const init = {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };

    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      init.signal = AbortSignal.timeout(timeoutMs);
    }

    let response;
    try {
      response = await fetchImpl(url, init);
    } catch (error) {
      const failure = new InstagramApiError(
        `Falha de rede na API do Instagram: ${error.message}`,
        { retriable: true },
      );
      if (attempt <= retries) {
        await sleep(retryDelayMs * attempt);
        continue;
      }
      throw failure;
    }

    const text = await response.text().catch(() => '');
    let data = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text.slice(0, 300) };
      }
    }

    if (response.ok) return data;

    const apiError = data?.error || {};
    const message = apiError.error_user_msg || apiError.message || `HTTP ${response.status}`;
    const retriable = response.status >= 500 || response.status === 429;
    const failure = new InstagramApiError(`Instagram: ${message} (HTTP ${response.status})`, {
      status: response.status,
      code: apiError.code ?? null,
      subcode: apiError.error_subcode ?? null,
      fbtraceId: apiError.fbtrace_id || '',
      body: data,
      retriable,
    });

    if (retriable && attempt <= retries) {
      await sleep(retryDelayMs * attempt);
      continue;
    }

    throw failure;
  }
}

export async function createCarouselItem(ctx) {
  const data = await request({
    method: 'POST',
    route: `${encodeURIComponent(ctx.userId)}/media`,
    body: {
      image_url: ctx.imageUrl,
      is_carousel_item: true,
      alt_text: ctx.altText,
    },
    ...requestContext(ctx),
  });

  if (!data?.id) {
    throw new InstagramApiError('A API não retornou o id do container filho.', { body: data });
  }

  return String(data.id);
}

export async function getContainerStatus(ctx) {
  const data = await request({
    method: 'GET',
    route: `${encodeURIComponent(ctx.containerId)}?fields=status_code`,
    ...requestContext(ctx),
  });

  return { status: String(data?.status_code || ''), body: data };
}

export async function waitForContainer(ctx) {
  const attempts = Number.isInteger(ctx.attempts) && ctx.attempts > 0 ? ctx.attempts : 60;
  const intervalMs = Number.isInteger(ctx.intervalMs) && ctx.intervalMs >= 0 ? ctx.intervalMs : 2000;
  const sleep = ctx.sleep ?? defaultSleep;
  let last = '';

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const { status, body } = await getContainerStatus({
      ...ctx,
      retries: ctx.retries ?? 2,
    });
    last = status;

    if (status === 'FINISHED') return status;

    if (status === 'ERROR' || status === 'EXPIRED') {
      throw new InstagramApiError(
        `Container ${ctx.containerId} terminou com status ${status}.`,
        { body },
      );
    }

    if (attempt < attempts) await sleep(intervalMs);
  }

  throw new InstagramApiError(
    `Tempo esgotado aguardando o container ${ctx.containerId} (último status: ${last || 'desconhecido'}).`,
  );
}

export async function createCarouselContainer(ctx) {
  const data = await request({
    method: 'POST',
    route: `${encodeURIComponent(ctx.userId)}/media`,
    body: {
      media_type: 'CAROUSEL',
      children: ctx.children.join(','),
      caption: ctx.caption,
    },
    ...requestContext(ctx),
  });

  if (!data?.id) {
    throw new InstagramApiError('A API não retornou o id do container do carrossel.', {
      body: data,
    });
  }

  return String(data.id);
}

export async function publishContainer(ctx) {
  const data = await request({
    method: 'POST',
    route: `${encodeURIComponent(ctx.userId)}/media_publish`,
    body: { creation_id: ctx.creationId },
    ...requestContext(ctx),
    // Nunca repetir media_publish automaticamente: se a resposta se perder,
    // o chamador confere as mídias recentes antes de decidir.
    retries: 0,
  });

  if (!data?.id) {
    throw new InstagramApiError('A API não retornou o id da mídia publicada.', { body: data });
  }

  return { mediaId: String(data.id) };
}

export async function getMediaPermalink(ctx) {
  const data = await request({
    method: 'GET',
    route: `${encodeURIComponent(ctx.mediaId)}?fields=permalink`,
    ...requestContext(ctx),
    retries: ctx.retries ?? 2,
  });

  return String(data?.permalink || '');
}

export async function listRecentMedia(ctx) {
  const limit = Number.isInteger(ctx.limit) && ctx.limit > 0 ? ctx.limit : 10;
  const data = await request({
    method: 'GET',
    route: `${encodeURIComponent(ctx.userId)}/media?fields=id,caption,timestamp,permalink&limit=${limit}`,
    ...requestContext(ctx),
    retries: ctx.retries ?? 2,
  });

  return Array.isArray(data?.data) ? data.data : [];
}

/** Tipo e dados básicos de uma mídia (FEED, STORY, REELS). */
export async function getMediaInfo(ctx) {
  return request({
    method: 'GET',
    route: `${encodeURIComponent(ctx.mediaId)}?fields=id,media_product_type,media_type,permalink,timestamp`,
    ...requestContext(ctx),
    retries: ctx.retries ?? 2,
  });
}

/**
 * Insights de uma mídia (`instagram_business_manage_insights`). Devolve a
 * resposta crua (`data[]`); a interpretação fica em sponsor-insights.mjs.
 */
export async function getMediaInsights(ctx) {
  const metrics = ctx.metrics.map(encodeURIComponent).join(',');
  return request({
    method: 'GET',
    route: `${encodeURIComponent(ctx.mediaId)}/insights?metric=${metrics}`,
    ...requestContext(ctx),
    retries: ctx.retries ?? 2,
  });
}
