/**
 * Cliente mínimo da GA4 Data API (v1beta, runReport e metadata) sem
 * dependências: a conta de serviço assina um JWT (RS256) e troca por um access token.
 *
 * A conta de serviço é a mesma do Google Sheets (GOOGLE_CREDENTIALS) e
 * precisa do papel "Leitor" na propriedade GA4 (GA4_PROPERTY_ID, numérico).
 */

import crypto from 'node:crypto';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const API = 'https://analyticsdata.googleapis.com/v1beta';

/** Valida o JSON de GOOGLE_CREDENTIALS; as mensagens nunca citam o conteúdo. */
export function parseServiceAccount(raw) {
  let credentials;
  try {
    credentials = JSON.parse(raw);
  } catch {
    throw new Error('GOOGLE_CREDENTIALS inválido: o conteúdo não é um JSON válido.');
  }
  if (!credentials?.client_email || !credentials.private_key) {
    throw new Error('GOOGLE_CREDENTIALS sem client_email/private_key de conta de serviço.');
  }
  return credentials;
}

/** Lê GA4_PROPERTY_ID e GOOGLE_CREDENTIALS; lança erro com o que faltar. */
export function resolveGa4Config(env = process.env) {
  const propertyId = String(env.GA4_PROPERTY_ID || '').trim();
  const credentialsRaw = String(env.GOOGLE_CREDENTIALS || '').trim();
  const missing = [];
  if (!/^\d+$/.test(propertyId)) missing.push('GA4_PROPERTY_ID (numérico, não o G-…)');
  if (!credentialsRaw) missing.push('GOOGLE_CREDENTIALS');
  if (missing.length) {
    throw new Error(`GA4 Data API não configurada. Defina ${missing.join(' e ')}.`);
  }
  return { propertyId, credentials: parseServiceAccount(credentialsRaw) };
}

function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

/** JWT de asserção da conta de serviço (exportado para teste). */
export function signServiceAccountJwt(credentials, now = Math.floor(Date.now() / 1000)) {
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: credentials.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signature = crypto
    .createSign('RSA-SHA256')
    .update(`${header}.${claims}`)
    .sign(credentials.private_key)
    .toString('base64url');
  return `${header}.${claims}.${signature}`;
}

/** Erro HTTP com `status` e o `reason` do Google (ex.: SERVICE_DISABLED). */
function httpError(message, status, body) {
  const reason = body.error?.details?.find((detail) => detail.reason)?.reason;
  return Object.assign(new Error(message), { status, reason });
}

async function fetchAccessToken(credentials, fetchImpl) {
  const response = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: signServiceAccountJwt(credentials),
    }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.access_token) {
    throw httpError(
      `Falha ao autenticar no Google (${response.status}): ${body.error_description || body.error || 'sem detalhes'}`,
      response.status,
      body,
    );
  }
  return body.access_token;
}

/** Converte a resposta do runReport em objetos { dimensão: valor, métrica: número }. */
export function parseReportRows(response) {
  const dimensions = (response.dimensionHeaders ?? []).map((header) => header.name);
  const metrics = (response.metricHeaders ?? []).map((header) => header.name);
  return (response.rows ?? []).map((row) => {
    const record = {};
    dimensions.forEach((name, index) => {
      record[name] = row.dimensionValues?.[index]?.value ?? '';
    });
    metrics.forEach((name, index) => {
      record[name] = Number(row.metricValues?.[index]?.value ?? 0);
    });
    return record;
  });
}

/**
 * Cria um cliente com `authenticate()`, `runReport(body)` → linhas já
 * convertidas e `getMetadata([propertyId])` → dimensões e métricas da
 * propriedade. O id 0 devolve só os metadados comuns, sem exigir acesso.
 */
export function createGa4Client({ propertyId, credentials }, { fetchImpl = fetch } = {}) {
  let token;

  async function authenticate() {
    token ??= await fetchAccessToken(credentials, fetchImpl);
  }

  async function request(name, url, init = {}) {
    await authenticate();
    const response = await fetchImpl(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}` },
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw httpError(
        `${name} falhou (${response.status}): ${json.error?.message || 'sem detalhes'}`,
        response.status,
        json,
      );
    }
    return json;
  }

  return {
    authenticate,
    async runReport(body) {
      const json = await request('runReport', `${API}/properties/${propertyId}:runReport`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return parseReportRows(json);
    },
    getMetadata(id = propertyId) {
      return request('getMetadata', `${API}/properties/${id}/metadata`);
    },
  };
}
