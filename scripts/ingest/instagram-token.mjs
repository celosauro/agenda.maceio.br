#!/usr/bin/env node
/**
 * Gera, valida e renova o token da Instagram API (Instagram Login).
 *
 *   npm run ig:token                 # autoriza e grava o token de 60 dias
 *   npm run ig:token -- --check      # valida o token atual e o limite
 *   npm run ig:token -- --refresh    # renova o token por mais 60 dias
 *
 * Opções:
 *   --github          grava os secrets no GitHub via gh (requer auth + Environment;
 *                     também funciona com --check, sem renovar o token)
 *   --env NOME        nome do Environment (padrão: instagram)
 *   --port N          porta do callback (padrão: 8765; precisa bater com o dashboard)
 *   --no-write        não grava o .env.local
 *
 * Guia completo: docs/INSTAGRAM_META_SETUP.md
 */

import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

import { PROJECT_ROOT, loadLocalEnv } from '../lib/env.js';
import {
  DEFAULT_SCOPES,
  buildAuthorizeUrl,
  exchangeCode,
  exchangeLongLived,
  refreshLongLived,
  verifyToken,
  getPublishingLimit,
  maskSecret,
  upsertEnvFile,
} from '../lib/instagram-auth.mjs';

loadLocalEnv(path.join(PROJECT_ROOT, '.env.local'));
loadLocalEnv();

const DEFAULT_PORT = 8765;
const CALLBACK_TIMEOUT_MS = 5 * 60_000;

function parseArgs(argv) {
  const args = {
    check: false,
    refresh: false,
    github: false,
    env: 'instagram',
    port: DEFAULT_PORT,
    write: true,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--check') args.check = true;
    else if (arg === '--refresh') args.refresh = true;
    else if (arg === '--github') args.github = true;
    else if (arg === '--env') {
      args.env = argv[index + 1];
      index += 1;
    } else if (arg === '--port') {
      args.port = Number(argv[index + 1]);
      index += 1;
    } else if (arg === '--no-write') args.write = false;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`Argumento desconhecido: ${arg}`);
  }

  if (args.check && args.refresh) {
    throw new Error('Use --check ou --refresh, não os dois.');
  }

  if (!Number.isInteger(args.port) || args.port < 1024 || args.port > 65535) {
    throw new Error('--port deve ser um inteiro entre 1024 e 65535.');
  }

  if (!args.env || !/^[a-z0-9-]+$/i.test(args.env)) {
    throw new Error('--env exige um nome válido (ex.: instagram).');
  }

  return args;
}

function printHelp() {
  console.log(`Uso: npm run ig:token -- [opções]

  --check           valida o token atual e o limite de publicação
  --refresh         renova o token por mais 60 dias
  --github          grava IG_USER_ID e IG_ACCESS_TOKEN no GitHub (também com --check)
  --env NOME        Environment do GitHub (padrão: instagram)
  --port N          porta do callback (padrão: 8765)
  --no-write        não grava o .env.local
  --help            mostra esta ajuda`);
}

function requireEnv(name, hint = '') {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Defina ${name} no .env.local.${hint ? `\n${hint}` : ''}`);
  }
  return value;
}

function expiresAtFrom(expiresIn) {
  if (!expiresIn) return '';
  return new Date(Date.now() + expiresIn * 1000).toISOString();
}

function daysUntil(isoDate) {
  const target = Date.parse(isoDate);
  if (!Number.isFinite(target)) return null;
  return Math.floor((target - Date.now()) / 86_400_000);
}

function writeLocalEnv(values) {
  const envPath = path.join(PROJECT_ROOT, '.env.local');
  upsertEnvFile(envPath, values);
  return envPath;
}

function setGithubSecret(name, value, environment) {
  const result = spawnSync(
    'gh',
    ['secret', 'set', name, '--env', environment],
    { input: value, encoding: 'utf8' },
  );

  if (result.error?.code === 'ENOENT') {
    throw new Error('gh não encontrado. Instale o GitHub CLI ou rode sem --github.');
  }

  if (result.status !== 0) {
    throw new Error(`Falha ao gravar ${name} no GitHub: ${String(result.stderr || '').trim()}`);
  }

  console.log(`✓ Secret ${name} atualizado no Environment ${environment}.`);
}

function applyGithub({ userId, token, environment }) {
  const auth = spawnSync('gh', ['auth', 'status'], { encoding: 'utf8' });
  if (auth.status !== 0) {
    throw new Error('gh não está autenticado. Rode `gh auth login`.');
  }

  setGithubSecret('IG_USER_ID', userId, environment);
  setGithubSecret('IG_ACCESS_TOKEN', token, environment);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, (char) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char];
  });
}

function waitForCallback({ port, state, timeoutMs = CALLBACK_TIMEOUT_MS }) {
  return new Promise((resolve, reject) => {
    let settled = false;

    const server = http.createServer((request, response) => {
      const url = new URL(request.url, `http://127.0.0.1:${port}`);

      if (url.pathname !== '/callback') {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Not found');
        return;
      }

      const settle = (fn, title, value) => {
        if (settled) return;
        settled = true;

        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        response.end(
          `<!doctype html><meta charset="utf-8"><title>Agenda Maceió</title>` +
            `<body style="font-family:system-ui;padding:2rem;line-height:1.5">` +
            `<h1>${escapeHtml(title)}</h1>` +
            `<p>Você já pode fechar esta aba e voltar ao terminal.</p></body>`,
        );

        cleanup();
        fn(value);
      };

      const error = url.searchParams.get('error');
      const receivedState = url.searchParams.get('state');
      const code = url.searchParams.get('code');

      if (error) {
        settle(
          reject,
          'Autorização cancelada',
          new Error(`Autorização cancelada (${error}).`),
        );
        return;
      }

      if (receivedState !== state) {
        settle(reject, 'Estado inválido', new Error('state inválido; possível CSRF.'));
        return;
      }

      if (!code) {
        settle(reject, 'Código ausente', new Error('A Meta não retornou o parâmetro code.'));
        return;
      }

      settle(resolve, 'Pronto!', code.replace(/#_$/, ''));
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Tempo esgotado (5 min). Rode o comando de novo.'));
    }, timeoutMs);

    function cleanup() {
      clearTimeout(timer);
      server.close();
    }

    server.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });

    server.listen(port, '127.0.0.1');
  });
}

async function runCheck(args) {
  const token = requireEnv('IG_ACCESS_TOKEN');
  const configuredUserId = process.env.IG_USER_ID?.trim();
  const me = await verifyToken({ accessToken: token });
  const userId = configuredUserId || String(me.user_id ?? '');

  if (!userId) {
    throw new Error('Não foi possível descobrir o IG_USER_ID. Rode o mint novamente.');
  }

  const limit = await getPublishingLimit({ accessToken: token, userId });
  const expiresAt = process.env.IG_TOKEN_EXPIRES_AT?.trim();
  const days = expiresAt ? daysUntil(expiresAt) : null;

  console.log(`✓ Token válido para @${me.username ?? 'desconhecido'} (user_id ${userId}).`);
  console.log(`  Token: ${maskSecret(token)}`);

  if (expiresAt) {
    console.log(`  Validade: ${expiresAt}${days === null ? '' : ` (${days} dias)`}.`);
    if (days !== null && days <= 10) {
      console.warn('  ⚠️ Token perto de expirar. Rode com --refresh.');
    }
  } else {
    console.warn('  ⚠️ IG_TOKEN_EXPIRES_AT ausente; não é possível avisar sobre a validade.');
  }

  if (limit) {
    const total = limit.config?.quota_total ?? 100;
    console.log(`  Publicações nas últimas 24 h: ${limit.quota_usage ?? 0}/${total}.`);
  }

  if (args?.github) {
    applyGithub({ userId, token, environment: args.env });
  }
}

async function runRefresh(args) {
  const token = requireEnv('IG_ACCESS_TOKEN');
  const refreshed = await refreshLongLived({ accessToken: token });
  const expiresAt = expiresAtFrom(refreshed.expiresIn);

  if (args.write) {
    const envPath = writeLocalEnv({
      IG_ACCESS_TOKEN: refreshed.accessToken,
      IG_TOKEN_EXPIRES_AT: expiresAt,
    });
    console.log(`✓ Token renovado e gravado em ${path.relative(PROJECT_ROOT, envPath)}.`);
  } else {
    console.log('✓ Token renovado (não gravado por --no-write).');
  }

  console.log(`  Nova validade: ${expiresAt || 'desconhecida'}.`);

  if (args.github) {
    const userId = requireEnv('IG_USER_ID');
    applyGithub({ userId, token: refreshed.accessToken, environment: args.env });
  } else {
    console.log('  Para atualizar o GitHub:');
    console.log(`    npm run ig:token -- --refresh --github --env ${args.env}`);
  }
}

async function runMint(args) {
  const appId = requireEnv(
    'IG_APP_ID',
    'Crie o app em https://developers.facebook.com/apps e copie o Instagram App ID.',
  );
  const appSecret = requireEnv(
    'IG_APP_SECRET',
    'Copie o App Secret em Business login settings. Mantenha só na máquina local.',
  );

  const redirectUri = `http://127.0.0.1:${args.port}/callback`;
  const state = crypto.randomBytes(16).toString('hex');
  const authorizeUrl = buildAuthorizeUrl({
    appId,
    redirectUri,
    state,
    scopes: DEFAULT_SCOPES,
  });

  console.log('\n1. Abra a URL abaixo no navegador e clique em "Permitir":\n');
  console.log(authorizeUrl);
  console.log(`\n2. Aguardando o retorno em ${redirectUri} …`);
  console.log(`   Se o navegador mostrar "Invalid redirect_uri", cadastre ${redirectUri}`);
  console.log('   em Business login settings → OAuth Redirect URIs (sem barra no final) e rode de novo.');

  const code = await waitForCallback({ port: args.port, state });

  console.log('3. Código recebido. Trocando por token de longa duração…');
  const short = await exchangeCode({ appId, appSecret, redirectUri, code });
  const long = await exchangeLongLived({ appSecret, accessToken: short.accessToken });
  const expiresAt = expiresAtFrom(long.expiresIn);

  let me = null;
  try {
    me = await verifyToken({ accessToken: long.accessToken });
  } catch (error) {
    console.warn(`  ⚠️ Não foi possível validar /me: ${error.message}`);
  }

  const userId = short.userId || String(me?.user_id ?? '');
  if (!userId) {
    throw new Error('A Meta não retornou user_id. Verifique as permissões do app.');
  }

  if (args.write) {
    const envPath = writeLocalEnv({
      IG_USER_ID: userId,
      IG_ACCESS_TOKEN: long.accessToken,
      IG_TOKEN_EXPIRES_AT: expiresAt,
    });
    console.log(
      `✓ Credenciais gravadas em ${path.relative(PROJECT_ROOT, envPath)} (ignorado pelo Git).`,
    );
  } else {
    console.log('✓ Token obtido (não gravado por --no-write).');
  }

  const limit = await getPublishingLimit({ accessToken: long.accessToken, userId });

  console.log('\nResumo:');
  console.log(`  Conta: @${me?.username ?? 'desconhecida'}`);
  console.log(`  IG_USER_ID: ${userId}`);
  console.log(`  IG_ACCESS_TOKEN: ${maskSecret(long.accessToken)}`);
  console.log(`  Validade: ${expiresAt || 'desconhecida'}`);

  if (limit) {
    console.log(
      `  Publicações nas últimas 24 h: ${limit.quota_usage ?? 0}/${limit.config?.quota_total ?? 100}`,
    );
  }

  if (args.github) {
    applyGithub({ userId, token: long.accessToken, environment: args.env });
  } else {
    console.log('\nPara configurar o GitHub (Environment previamente criado):');
    console.log(`  npm run ig:token -- --github --env ${args.env}`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  if (args.check) {
    await runCheck(args);
  } else if (args.refresh) {
    await runRefresh(args);
  } else {
    await runMint(args);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`\n✖ ${error.message}\n`);
    process.exitCode = 1;
  });
}
