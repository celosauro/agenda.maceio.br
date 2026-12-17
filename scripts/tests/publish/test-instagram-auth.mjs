import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  DEFAULT_SCOPES,
  InstagramAuthError,
  buildAuthorizeUrl,
  exchangeCode,
  exchangeLongLived,
  refreshLongLived,
  verifyToken,
  getPublishingLimit,
  maskSecret,
  upsertEnvFile,
} from '../../lib/instagram-auth.mjs';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('buildAuthorizeUrl inclui escopos, state e redirect', () => {
  const url = new URL(
    buildAuthorizeUrl({
      appId: '123',
      redirectUri: 'http://127.0.0.1:8765/callback',
      state: 'abc',
    }),
  );

  assert.equal(url.hostname, 'www.instagram.com');
  assert.equal(url.pathname, '/oauth/authorize');
  assert.equal(url.searchParams.get('client_id'), '123');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('redirect_uri'), 'http://127.0.0.1:8765/callback');
  assert.equal(url.searchParams.get('state'), 'abc');
  assert.equal(url.searchParams.get('scope'), DEFAULT_SCOPES.join(','));
});

test('exchangeCode troca o code por token curto', async () => {
  let captured = null;

  const result = await exchangeCode({
    appId: '123',
    appSecret: 'secret',
    redirectUri: 'http://127.0.0.1:8765/callback',
    code: 'code-1',
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init };
      return jsonResponse({
        data: [
          {
            access_token: 'short-token',
            user_id: '1784',
            permissions: 'instagram_business_basic,instagram_business_content_publish',
          },
        ],
      });
    },
  });

  assert.equal(captured.url, 'https://api.instagram.com/oauth/access_token');
  assert.equal(captured.init.method, 'POST');
  assert.ok(captured.init.body instanceof FormData);
  assert.equal(captured.init.body.get('client_id'), '123');
  assert.equal(captured.init.body.get('client_secret'), 'secret');
  assert.equal(captured.init.body.get('grant_type'), 'authorization_code');
  assert.equal(captured.init.body.get('code'), 'code-1');

  assert.equal(result.accessToken, 'short-token');
  assert.equal(result.userId, '1784');
});

test('exchangeCode explica code expirado', async () => {
  await assert.rejects(
    () =>
      exchangeCode({
        appId: '123',
        appSecret: 'secret',
        redirectUri: 'http://127.0.0.1:8765/callback',
        code: 'velho',
        fetchImpl: async () =>
          jsonResponse(
            { error_type: 'OAuthException', error_message: 'Matching code was not found' },
            400,
          ),
      }),
    (error) => {
      assert.ok(error instanceof InstagramAuthError);
      assert.match(error.message, /Matching code was not found/);
      assert.match(error.message, /Redirect URI/);
      return true;
    },
  );
});

test('exchangeLongLived usa ig_exchange_token', async () => {
  let captured = null;

  const result = await exchangeLongLived({
    appSecret: 'secret',
    accessToken: 'short-token',
    fetchImpl: async (url) => {
      captured = new URL(String(url));
      return jsonResponse({ access_token: 'long-token', expires_in: 5183944 });
    },
  });

  assert.equal(captured.pathname, '/access_token');
  assert.equal(captured.searchParams.get('grant_type'), 'ig_exchange_token');
  assert.equal(captured.searchParams.get('client_secret'), 'secret');
  assert.equal(captured.searchParams.get('access_token'), 'short-token');
  assert.equal(result.accessToken, 'long-token');
  assert.equal(result.expiresIn, 5183944);
});

test('refreshLongLived usa ig_refresh_token', async () => {
  let captured = null;

  const result = await refreshLongLived({
    accessToken: 'long-token',
    fetchImpl: async (url) => {
      captured = new URL(String(url));
      return jsonResponse({ access_token: 'new-token', expires_in: 3600 });
    },
  });

  assert.equal(captured.pathname, '/refresh_access_token');
  assert.equal(captured.searchParams.get('grant_type'), 'ig_refresh_token');
  assert.equal(result.accessToken, 'new-token');
  assert.equal(result.expiresIn, 3600);
});

test('verifyToken consulta /me com user_id e username', async () => {
  let captured = null;

  const result = await verifyToken({
    accessToken: 'token',
    fetchImpl: async (url) => {
      captured = new URL(String(url));
      return jsonResponse({ user_id: '1784', username: 'agendamaceio' });
    },
  });

  assert.equal(captured.pathname, '/v27.0/me');
  assert.equal(captured.searchParams.get('fields'), 'user_id,username');
  assert.equal(captured.searchParams.get('access_token'), 'token');
  assert.equal(result.username, 'agendamaceio');
});

test('getPublishingLimit devolve o primeiro item de data', async () => {
  let captured = null;

  const result = await getPublishingLimit({
    accessToken: 'token',
    userId: '1784',
    fetchImpl: async (url) => {
      captured = new URL(String(url));
      return jsonResponse({
        data: [{ quota_usage: 3, config: { quota_total: 100, quota_duration: 86400 } }],
      });
    },
  });

  assert.equal(captured.pathname, '/v27.0/1784/content_publishing_limit');
  assert.equal(captured.searchParams.get('fields'), 'quota_usage,config');
  assert.equal(result.quota_usage, 3);
  assert.equal(result.config.quota_total, 100);
});

test('getPublishingLimit devolve null quando não há data', async () => {
  const result = await getPublishingLimit({
    accessToken: 'token',
    userId: '1784',
    fetchImpl: async () => jsonResponse({ data: [] }),
  });

  assert.equal(result, null);
});

test('maskSecret não expõe o token inteiro', () => {
  assert.equal(maskSecret('abc'), '***');
  assert.equal(maskSecret('abcdefghijklmnop'), 'abcd…mnop (16 caracteres)');
});

test('upsertEnvFile atualiza chaves sem duplicar', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-auth-'));
  const file = path.join(dir, '.env.local');

  try {
    fs.writeFileSync(file, '# comentário\nIG_USER_ID=antigo\nOUTRA=1\n', 'utf8');

    upsertEnvFile(file, { IG_USER_ID: 'novo', IG_ACCESS_TOKEN: 'token' });

    const lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n');
    assert.deepEqual(lines, [
      '# comentário',
      'IG_USER_ID=novo',
      'OUTRA=1',
      'IG_ACCESS_TOKEN=token',
    ]);

    upsertEnvFile(file, { IG_USER_ID: 'outro' });

    const text = fs.readFileSync(file, 'utf8');
    assert.equal(text.match(/^IG_USER_ID=/gm).length, 1);
    assert.match(text, /^IG_USER_ID=outro$/m);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('upsertEnvFile cria o arquivo quando não existe', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-auth-'));
  const file = path.join(dir, '.env.local');

  try {
    upsertEnvFile(file, { IG_USER_ID: '1784' });
    assert.equal(fs.readFileSync(file, 'utf8'), 'IG_USER_ID=1784\n');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
