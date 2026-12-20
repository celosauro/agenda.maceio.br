/**
 * Autenticação da Instagram API com Instagram Login.
 *
 * Funções puras o suficiente para serem testadas com um `fetch` falso:
 * - buildAuthorizeUrl: monta a URL de consentimento;
 * - exchangeCode: troca o code (1 h, uso único) por token curto;
 * - exchangeLongLived: troca o token curto pelo token de 60 dias;
 * - refreshLongLived: renova o token de 60 dias;
 * - verifyToken: valida o token e devolve o perfil;
 * - getPublishingLimit: consulta o limite de 100 posts/24 h;
 * - upsertEnvFile: grava/atualiza chaves no .env.local sem duplicar.
 *
 * O App Secret nunca sai da máquina local: ele só é usado em exchangeCode e
 * exchangeLongLived. Nenhuma função imprime o token.
 */

import fs from 'node:fs';

const AUTHORIZE_URL = 'https://www.instagram.com/oauth/authorize';
const CODE_TOKEN_URL = 'https://api.instagram.com/oauth/access_token';
const GRAPH_URL = 'https://graph.instagram.com';

export const DEFAULT_SCOPES = Object.freeze([
  'instagram_business_basic',
  'instagram_business_content_publish',
  // Leitura de insights das peças patrocinadas (sponsor-insights.mjs).
  'instagram_business_manage_insights',
]);
export const DEFAULT_API_VERSION = 'v27.0';

export class InstagramAuthError extends Error {
  constructor(message, { status = 0, body = null, hint = '' } = {}) {
    super(message);
    this.name = 'InstagramAuthError';
    this.status = status;
    this.body = body;
    this.hint = hint;
  }
}

function apiMessage(body) {
  return (
    body?.error?.error_user_msg ||
    body?.error_message ||
    body?.error?.message ||
    body?.message ||
    ''
  );
}

async function readJson(response) {
  const text = await response.text();
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    throw new InstagramAuthError(`Resposta não-JSON (HTTP ${response.status}).`, {
      status: response.status,
    });
  }
}

function failure(response, body, hint) {
  const detail = apiMessage(body) || `HTTP ${response.status}`;
  const suffix = hint ? ` ${hint}` : '';
  return new InstagramAuthError(`Instagram: ${detail}.${suffix}`, {
    status: response.status,
    body,
    hint,
  });
}

export function buildAuthorizeUrl({
  appId,
  redirectUri,
  state,
  scopes = DEFAULT_SCOPES,
}) {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set('client_id', appId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', scopes.join(','));
  url.searchParams.set('state', state);
  return url.toString();
}

export async function exchangeCode({
  appId,
  appSecret,
  redirectUri,
  code,
  fetchImpl = fetch,
}) {
  const body = new FormData();
  body.set('client_id', appId);
  body.set('client_secret', appSecret);
  body.set('grant_type', 'authorization_code');
  body.set('redirect_uri', redirectUri);
  body.set('code', code);

  const response = await fetchImpl(CODE_TOKEN_URL, { method: 'POST', body });
  const data = await readJson(response);

  if (!response.ok) {
    throw failure(
      response,
      data,
      'Confira se a Redirect URI cadastrada é exatamente a usada aqui.',
    );
  }

  const entry = Array.isArray(data?.data) ? data.data[0] : data;
  if (!entry?.access_token) {
    throw new InstagramAuthError('A Meta não retornou access_token.', {
      status: response.status,
      body: data,
      hint: 'O code vale 1 hora e só pode ser usado uma vez.',
    });
  }

  return {
    accessToken: entry.access_token,
    userId: String(entry.user_id ?? ''),
    permissions: String(entry.permissions ?? ''),
  };
}

export async function exchangeLongLived({ appSecret, accessToken, fetchImpl = fetch }) {
  const url = new URL(`${GRAPH_URL}/access_token`);
  url.searchParams.set('grant_type', 'ig_exchange_token');
  url.searchParams.set('client_secret', appSecret);
  url.searchParams.set('access_token', accessToken);

  const response = await fetchImpl(url);
  const data = await readJson(response);

  if (!response.ok || !data.access_token) {
    throw failure(response, data, 'Token curto inválido ou expirado.');
  }

  return {
    accessToken: data.access_token,
    expiresIn: Number(data.expires_in) || 0,
  };
}

export async function refreshLongLived({ accessToken, fetchImpl = fetch }) {
  const url = new URL(`${GRAPH_URL}/refresh_access_token`);
  url.searchParams.set('grant_type', 'ig_refresh_token');
  url.searchParams.set('access_token', accessToken);

  const response = await fetchImpl(url);
  const data = await readJson(response);

  if (!response.ok || !data.access_token) {
    throw failure(
      response,
      data,
      'O token precisa ter ao menos 24 h e não pode estar expirado.',
    );
  }

  return {
    accessToken: data.access_token,
    expiresIn: Number(data.expires_in) || 0,
  };
}

export async function verifyToken({
  accessToken,
  apiVersion = DEFAULT_API_VERSION,
  fetchImpl = fetch,
}) {
  const url = new URL(`${GRAPH_URL}/${apiVersion}/me`);
  url.searchParams.set('fields', 'user_id,username');
  url.searchParams.set('access_token', accessToken);

  const response = await fetchImpl(url);
  const data = await readJson(response);

  if (!response.ok) throw failure(response, data, 'Token inválido ou expirado.');
  return data;
}

export async function getPublishingLimit({
  accessToken,
  userId,
  apiVersion = DEFAULT_API_VERSION,
  fetchImpl = fetch,
}) {
  const url = new URL(
    `${GRAPH_URL}/${apiVersion}/${encodeURIComponent(userId)}/content_publishing_limit`,
  );
  url.searchParams.set('fields', 'quota_usage,config');
  url.searchParams.set('access_token', accessToken);

  const response = await fetchImpl(url);
  const data = await readJson(response);

  if (!response.ok) {
    throw failure(response, data, 'Confira IG_USER_ID e as permissões do app.');
  }

  return Array.isArray(data?.data) ? (data.data[0] ?? null) : null;
}

export function maskSecret(value) {
  const text = String(value ?? '');
  if (text.length <= 10) return '***';
  return `${text.slice(0, 4)}…${text.slice(-4)} (${text.length} caracteres)`;
}

export function upsertEnvFile(filePath, values) {
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  const pending = new Set(Object.keys(values));
  const output = [];

  for (const line of existing.split(/\r?\n/)) {
    const match = /^([A-Z0-9_]+)=/.exec(line);
    if (match && pending.has(match[1])) {
      output.push(`${match[1]}=${values[match[1]]}`);
      pending.delete(match[1]);
    } else {
      output.push(line);
    }
  }

  while (output.length > 0 && output[output.length - 1] === '') output.pop();

  for (const key of pending) output.push(`${key}=${values[key]}`);

  fs.writeFileSync(filePath, `${output.join('\n')}\n`, 'utf8');
  return filePath;
}
