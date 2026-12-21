import fs from 'node:fs';
import path from 'node:path';

import { deleteCampaign, getCampaignsState } from './campaigns.mjs';
import { getEvent, getTaxonomy, listEvents, simulateEventPatch, updateEvent } from './events.mjs';
import { ApiError } from './http-error.mjs';
import { IMAGES_DIR, REPO_ROOT } from './repo.mjs';

const MAX_BODY_BYTES = 1024 * 1024;
const LOOPBACK_HOST_RE = /^(127\.0\.0\.1|localhost)(:\d+)?$/i;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(body);
}

const IMAGE_TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const IMAGE_NAME_RE = /^[\w-]+\.(jpg|png|webp)$/;

/** Miniatura da coleta. O nome não aceita barra nem `..`: não sai da pasta. */
function sendImage(res, root, name) {
  const file = path.join(root, IMAGES_DIR, name);
  if (!IMAGE_NAME_RE.test(name) || !fs.existsSync(file)) {
    throw new ApiError(404, 'Imagem não encontrada.');
  }
  const body = fs.readFileSync(file);
  res.statusCode = 200;
  res.setHeader('Content-Type', IMAGE_TYPES[path.extname(name)]);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(body);
}

function checkRequest(req) {
  const host = req.headers.host;
  if (!host || !LOOPBACK_HOST_RE.test(host)) {
    throw new ApiError(403, 'Host não permitido: o admin só aceita acesso local (127.0.0.1/localhost).');
  }
  const origin = req.headers.origin;
  if (origin) {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      throw new ApiError(403, 'Origem inválida.');
    }
    if (parsed.protocol !== 'http:' || parsed.host !== host.toLowerCase()) {
      throw new ApiError(403, 'Origem não permitida.');
    }
  }
  // Escritas só com JSON: um formulário de outro site não consegue enviar
  // application/json sem preflight CORS, que este servidor nunca autoriza.
  const method = req.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') {
      throw new ApiError(415, 'Envie o corpo como application/json.');
    }
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new ApiError(413, 'Corpo da requisição muito grande.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new ApiError(400, 'Corpo JSON deve ser um objeto.'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new ApiError(400, 'JSON inválido no corpo da requisição.'));
      }
    });
    req.on('error', (error) => reject(error));
  });
}

function requireObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ApiError(400, `${label} ausente ou inválido.`);
  }
  return value;
}

/**
 * Cria o handler da API local. Sem dependências de servidor: pode ser montado
 * como middleware do Vite ou em um http.createServer nos testes.
 */
export function createAdminApi({ root = REPO_ROOT, now = () => new Date() } = {}) {
  const nowFn = typeof now === 'function' ? now : () => now;

  async function route(req, res) {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    if (pathname !== '/api' && !pathname.startsWith('/api/')) return null;

    checkRequest(req);
    const segments = pathname
      .split('/')
      .filter(Boolean)
      .slice(1)
      .map((segment) => {
        try {
          return decodeURIComponent(segment);
        } catch {
          throw new ApiError(400, 'Caminho inválido.');
        }
      });
    const [resource, id, action] = segments;
    const method = req.method ?? 'GET';

    if (resource === 'taxonomy' && method === 'GET' && segments.length === 1) {
      return getTaxonomy(root);
    }

    if (resource === 'images' && method === 'GET' && segments.length === 2) {
      sendImage(res, root, id);
      return undefined;
    }

    if (resource === 'events') {
      if (!id && method === 'GET') {
        return listEvents(root, {
          q: url.searchParams.get('q') ?? '',
          filter: url.searchParams.get('filter') ?? 'upcoming',
          page: url.searchParams.get('page') ?? 1,
          pageSize: url.searchParams.get('pageSize') ?? 50,
          now: nowFn(),
        });
      }
      if (id && !action && method === 'GET') {
        return getEvent(root, id, { now: nowFn() });
      }
      if (id && action === 'simulate' && method === 'POST') {
        const body = await readJsonBody(req);
        return simulateEventPatch(root, id, requireObject(body.event, 'event'), {
          campaign: body.campaign,
          now: nowFn(),
        });
      }
      if (id && !action && method === 'PUT') {
        const body = await readJsonBody(req);
        return updateEvent(root, id, requireObject(body.event, 'event'), {
          campaign: body.campaign,
          version: body.version,
          now: nowFn(),
        });
      }
    }

    if (resource === 'campaigns' && !action) {
      if (!id && method === 'GET') return getCampaignsState(root, { now: nowFn() });
      if (id && method === 'DELETE') {
        const body = await readJsonBody(req);
        return deleteCampaign(root, id, { version: body.version, now: nowFn() });
      }
    }

    throw new ApiError(404, 'Rota da API não encontrada.');
  }

  return async function adminApi(req, res, next) {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname !== '/api' && !url.pathname.startsWith('/api/')) {
      if (typeof next === 'function') next();
      return;
    }

    try {
      const result = await route(req, res);
      if (result !== undefined) sendJson(res, 200, result);
    } catch (error) {
      if (error instanceof ApiError) {
        sendJson(res, error.status, { error: error.message, ...error.details });
        return;
      }
      console.error('[admin] erro inesperado:', error);
      sendJson(res, 500, { error: 'Erro interno no admin local.' });
    }
  };
}
