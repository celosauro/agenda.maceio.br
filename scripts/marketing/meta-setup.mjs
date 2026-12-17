#!/usr/bin/env node
/**
 * Automação assistida do painel Meta para configurar o app Instagram Login.
 *
 * Roda em uma sessão autenticada:
 * - padrão: perfil persistente em .cache/meta-setup/profile. No primeiro uso,
 *   faça login manualmente na janela do Chromium; a sessão fica salva para as
 *   próximas execuções (o script nunca acessa senha, 2FA ou captcha);
 * - --cdp URL: conecta a um Chrome já aberto com --remote-debugging-port e usa
 *   uma aba nova da sessão logada.
 *
 * O que o script tenta fazer sozinho:
 * 1. detectar se a sessão está logada (e esperar o login manual, se preciso);
 * 2. criar o app (Other -> Business) ou abrir um app existente com --app-name;
 * 3. adicionar o produto Instagram;
 * 4. cadastrar a Redirect URI do Business Login;
 * 5. orientar a inclusão da conta do Instagram e ler App ID/Secret (best-effort),
 *    gravando no .env com --write-env.
 *
 * Quando um seletor falha (o painel da Meta muda com frequência), o script
 * salva um print em .cache/meta-setup/artifacts/ e pausa para você concluir a
 * etapa na janela aberta, retomando em seguida. Não use em CI.
 *
 * Guia: docs/INSTAGRAM_META_SETUP.md
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { pathToFileURL } from 'node:url';

import { chromium } from 'playwright';

import { PROJECT_ROOT } from '../lib/env.js';
import { maskSecret, upsertEnvFile } from '../lib/instagram-auth.mjs';

const APPS_URL = 'https://developers.facebook.com/apps/';
const DEFAULT_PROFILE = path.join(PROJECT_ROOT, '.cache/meta-setup/profile');
const DEFAULT_ARTIFACTS = path.join(PROJECT_ROOT, '.cache/meta-setup/artifacts');

function parseArgs(argv) {
  const args = {
    profile: DEFAULT_PROFILE,
    artifacts: DEFAULT_ARTIFACTS,
    appName: 'Agenda Maceió Publisher',
    metaAppId: '',
    setupUrl: '',
    email: process.env.IG_CONTACT_EMAIL?.trim() || '',
    redirectUri: 'http://127.0.0.1:8765/callback',
    loginTimeoutMinutes: 10,
    slowMo: 120,
    channel: '',
    cdp: '',
    headless: false,
    interactive: true,
    dryRun: false,
    writeEnv: false,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    let arg = argv[index];
    let inline;

    if (arg.startsWith('--') && arg.includes('=')) {
      const at = arg.indexOf('=');
      inline = arg.slice(at + 1);
      arg = arg.slice(0, at);
    }

    const take = () => {
      if (inline !== undefined) return inline;
      index += 1;
      if (index >= argv.length) throw new Error(`${arg} exige um valor.`);
      return argv[index];
    };

    switch (arg) {
      case '--profile':
        args.profile = path.resolve(PROJECT_ROOT, take());
        break;
      case '--artifacts':
        args.artifacts = path.resolve(PROJECT_ROOT, take());
        break;
      case '--app-name':
        args.appName = take();
        break;
      case '--app-id':
        args.metaAppId = take();
        break;
      case '--setup-url':
        args.setupUrl = take();
        break;
      case '--email':
        args.email = take();
        break;
      case '--redirect-uri':
        args.redirectUri = take();
        break;
      case '--login-timeout':
        args.loginTimeoutMinutes = Number(take());
        break;
      case '--slow-mo':
        args.slowMo = Number(take());
        break;
      case '--channel':
        args.channel = take();
        break;
      case '--cdp':
        args.cdp = take();
        break;
      case '--headless':
        args.headless = true;
        break;
      case '--dry-run':
        args.dryRun = true;
        break;
      case '--write-env':
        args.writeEnv = true;
        break;
      case '--no-interactive':
        args.interactive = false;
        break;
      case '--help':
      case '-h':
        args.help = true;
        break;
      default:
        throw new Error(`Argumento desconhecido: ${arg}`);
    }
  }

  if (!args.help) {
    if (!args.appName.trim()) throw new Error('--app-name não pode ser vazio.');
    if (args.metaAppId && !/^\d{6,25}$/.test(args.metaAppId)) {
      throw new Error('--app-id deve ser o Meta App ID numérico (o número em /apps/<id>/).');
    }
    if (args.setupUrl) {
      let parsed;
      try {
        parsed = new URL(args.setupUrl);
      } catch {
        throw new Error('--setup-url deve ser uma URL válida, ex.: https://developers.facebook.com/apps/<id>/instagram-business/API-Setup/');
      }
      if (parsed.protocol !== 'https:' || parsed.hostname !== 'developers.facebook.com') {
        throw new Error('--setup-url deve apontar para developers.facebook.com.');
      }
    }
    if (!Number.isFinite(args.loginTimeoutMinutes) || args.loginTimeoutMinutes < 0) {
      throw new Error('--login-timeout deve ser >= 0 (minutos).');
    }
    if (!Number.isFinite(args.slowMo) || args.slowMo < 0) {
      throw new Error('--slow-mo deve ser >= 0 (ms).');
    }
    try {
      const parsed = new URL(args.redirectUri);
      if (!/^https?:$/.test(parsed.protocol)) throw new Error('protocolo');
    } catch {
      throw new Error(
        '--redirect-uri deve ser uma URL http(s), ex.: http://127.0.0.1:8765/callback',
      );
    }
  }

  return args;
}

function printHelp() {
  console.log(`Uso: npm run meta:setup -- [opções]

Sessão:
  --profile DIR        Perfil persistente do Chromium (padrão: .cache/meta-setup/profile)
  --cdp URL            Conecta a um Chrome já aberto (ex.: http://127.0.0.1:9222)
  --channel NOME       Canal do Chromium (ex.: chrome, msedge). Ignorado com --cdp
  --headless           Roda sem janela (só funciona se o perfil já estiver logado)
  --login-timeout MIN  Tempo de espera pelo login manual (padrão: 10 min; 0 = não espera)

App Meta:
  --app-name NOME      Nome do app a reutilizar/criar (padrão: "Agenda Maceió Publisher")
  --app-id ID          Meta App ID (o número em /apps/<id>/); usa este app e pula busca/criação
  --setup-url URL      URL da página API Setup do app; abre direto após o login
                       (ex.: https://developers.facebook.com/apps/<id>/instagram-business/API-Setup/)
  --email EMAIL        E-mail de contato usado na criação do app
  --redirect-uri URL   Redirect URI do Business Login (padrão: http://127.0.0.1:8765/callback)
  --write-env          Tenta ler o Instagram App ID/Secret da tela e gravar no .env

Execução:
  --dry-run            Só abre o painel, mostra se está logado e lista apps
  --no-interactive     Nunca pausa para etapas manuais; falha com print
  --slow-mo MS         Pausa entre ações do Playwright (padrão: 120)
  --artifacts DIR      Diretório de prints (padrão: .cache/meta-setup/artifacts)
  --help               Mostra esta ajuda

Exemplos:
  npm run meta:setup -- --dry-run
  npm run meta:setup -- --email voce@exemplo.com
  npm run meta:setup -- --email voce@exemplo.com --write-env
  npm run meta:setup -- --setup-url "https://developers.facebook.com/apps/<id>/instagram-business/API-Setup/" --write-env
  npm run meta:setup -- --cdp http://127.0.0.1:9222

O --app-id/--setup-url usam o Meta App ID (o número em /apps/<id>/), diferente
do Instagram App ID que aparece em Business login settings e vai no IG_APP_ID.

No primeiro uso, faça login manualmente na janela aberta. O script não preenche
senha, 2FA nem captcha e nunca imprime o App Secret.`);
}

// ---------------------------------------------------------------------------
// Utilidades de página
// ---------------------------------------------------------------------------

function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Procura o primeiro locator visível entre vários candidatos, sem lançar erro
 * quando nada aparece. `candidates` são funções que devolvem Locators.
 */
async function firstMatch(candidates, timeout = 8000) {
  const deadline = Date.now() + timeout;

  for (;;) {
    for (const make of candidates) {
      try {
        const loc = make().first();
        if ((await loc.count()) > 0 && (await loc.isVisible())) return loc;
      } catch {
        // candidato não encontrado ou página navegando: tenta o próximo
      }
    }
    if (Date.now() >= deadline) return null;
    await sleep(250);
  }
}

async function hasText(scope, regex, timeout = 3000) {
  const loc = await firstMatch([() => scope.getByText(regex)], timeout);
  return Boolean(loc);
}

async function clickVisible(scope, regex, { timeout = 8000 } = {}) {
  const loc = await firstMatch(
    [
      () => scope.getByRole('button', { name: regex }),
      () => scope.getByRole('link', { name: regex }),
      () => scope.getByRole('radio', { name: regex }),
      () => scope.getByRole('menuitem', { name: regex }),
      () => scope.getByText(regex, { exact: true }),
      () => scope.getByText(regex),
    ],
    timeout,
  );

  if (!loc) return false;

  try {
    await loc.click({ timeout: 8000 });
    return true;
  } catch {
    try {
      await loc.click({ timeout: 4000, force: true });
      return true;
    } catch {
      return false;
    }
  }
}

async function fillFirst(scope, regexes, value, timeout = 6000) {
  const candidates = [];
  for (const regex of regexes) {
    candidates.push(() => scope.getByLabel(regex));
    candidates.push(() => scope.getByPlaceholder(regex));
    candidates.push(() => scope.getByRole('textbox', { name: regex }));
  }

  const loc = await firstMatch(candidates, timeout);
  if (!loc) return false;

  try {
    await loc.fill(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Clica em um botão (ou link) próximo de um texto. Útil em cards de produto em
 * que o botão "Set up" não tem nome acessível único. Percorre todas as
 * ocorrências visíveis do texto, não só a primeira.
 */
async function clickControlNearText(scope, labelRegex, controlRegex, timeout = 8000) {
  const deadline = Date.now() + timeout;

  while (Date.now() < deadline) {
    const labels = scope.getByText(labelRegex);
    const count = Math.min(await labels.count().catch(() => 0), 12);

    for (let index = 0; index < count; index += 1) {
      const label = labels.nth(index);
      if (!(await label.isVisible().catch(() => false))) continue;

      for (const role of ['button', 'link']) {
        const control = label
          .locator('xpath=ancestor::*[.//' + (role === 'button' ? 'button' : 'a') + '][1]')
          .getByRole(role, { name: controlRegex })
          .first();

        if (
          (await control.count().catch(() => 0)) > 0 &&
          (await control.isVisible().catch(() => false))
        ) {
          try {
            await control.click({ timeout: 6000 });
            return true;
          } catch {
            // tenta o próximo controle
          }
        }
      }
    }

    await sleep(300);
  }

  return false;
}

async function shot(page, artifactsDir, name) {
  try {
    fs.mkdirSync(artifactsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(artifactsDir, `${stamp}-${name}.png`);
    await page.screenshot({ path: file, fullPage: false });
    return file;
  } catch {
    return '';
  }
}

async function pause(message) {
  if (!process.stdin.isTTY) {
    throw new Error(
      `Etapa manual necessária, mas o terminal não é interativo: ${message}`,
    );
  }

  const rl = readline.createInterface({ input, output });
  try {
    await rl.question(`\n⏸  ${message}\n   Pressione Enter para continuar… `);
  } finally {
    rl.close();
  }
}

async function manualStep(page, args, message) {
  const file = await shot(page, args.artifacts, 'manual');
  console.log(`\n⚠️  ${message}`);
  if (file) console.log(`   Print: ${file}`);
  if (!args.interactive) throw new Error(`Etapa manual necessária: ${message}`);
  await pause('Conclua a etapa acima na janela aberta.');
}

function appIdFromUrl(url) {
  const match = /\/apps\/(\d+)(?:\/|$)/.exec(url);
  return match ? match[1] : '';
}

// ---------------------------------------------------------------------------
// Sessão e login
// ---------------------------------------------------------------------------

async function openSession(args) {
  if (args.cdp) {
    const browser = await chromium.connectOverCDP(args.cdp);
    const context = browser.contexts()[0];
    if (!context) throw new Error('Nenhum contexto padrão disponível no CDP.');
    const page = await context.newPage();
    console.log(`✓ Conectado ao navegador via CDP (${args.cdp}); usando uma aba nova.`);
    return { page, close: async () => {} };
  }

  fs.mkdirSync(args.profile, { recursive: true });
  const context = await chromium.launchPersistentContext(args.profile, {
    headless: args.headless,
    viewport: { width: 1440, height: 900 },
    locale: 'pt-BR',
    slowMo: args.slowMo,
    ...(args.channel ? { channel: args.channel } : {}),
  });
  const page = context.pages()[0] ?? (await context.newPage());
  const relativeProfile = path.relative(PROJECT_ROOT, args.profile);
  console.log(
    `✓ Perfil persistente: ${relativeProfile.startsWith('..') ? args.profile : relativeProfile}`,
  );

  return {
    page,
    close: async () => {
      await context.close().catch(() => {});
    },
  };
}

function isOnLoginPage(page) {
  return /business\.facebook\.com\/business\/loginpage|\/login|\/checkpoint/i.test(page.url());
}

async function looksLoggedIn(page) {
  const url = page.url();
  if (isOnLoginPage(page)) return false;
  if (!/developers\.facebook\.com/.test(url)) return false;

  const marker = await firstMatch(
    [
      () => page.getByRole('button', { name: /criar app|create app/i }),
      () => page.getByRole('link', { name: /criar app|create app/i }),
      () => page.getByRole('link', { name: /^(meus apps|my apps)$/i }),
      () => page.getByText(/^(meus apps|my apps)$/i),
    ],
    1200,
  );
  if (marker) return true;

  return /\/apps\/\d+/.test(url);
}

async function waitUntilLoggedIn(page, args) {
  const timeoutMs = Math.max(0, args.loginTimeoutMinutes * 60_000);
  const deadline = Date.now() + timeoutMs;
  let told = false;

  for (;;) {
    if (await looksLoggedIn(page)) {
      console.log(`✓ Sessão autenticada (${page.url()}).`);
      return;
    }

    // Depois do login a Meta pode cair na raiz do developers; abre /apps/.
    if (/^https:\/\/developers\.facebook\.com\/?(\?.*)?$/.test(page.url())) {
      const loginLink = await firstMatch(
        [() => page.getByRole('link', { name: /^(login|entrar)$/i })],
        800,
      );
      if (!loginLink) {
        await page.goto(APPS_URL, { waitUntil: 'domcontentloaded' }).catch(() => {});
        await sleep(1500);
        continue;
      }
    }

    if (Date.now() >= deadline) break;

    if (!told) {
      console.log('\n🔐 A sessão ainda não está autenticada.');
      console.log('   Faça login manualmente na janela do Chromium que abriu.');
      console.log('   O script não preenche senha, 2FA nem captcha.');
      console.log('   Se o login não voltar ao painel, abra ' + APPS_URL + ' na janela.');
      console.log('   A sessão fica salva no perfil persistente para as próximas execuções.');
      told = true;
    }

    await sleep(2000);
  }

  const file = await shot(page, args.artifacts, 'login-timeout');
  throw new Error(
    `Login não concluído em ${args.loginTimeoutMinutes} min.` +
      (file ? ` Print: ${file}` : ''),
  );
}

// ---------------------------------------------------------------------------
// Apps
// ---------------------------------------------------------------------------

async function reportApps(page, args) {
  const apps = await page
    .evaluate(() => {
      const anchors = Array.from(document.querySelectorAll('a[href*="/apps/"]'));
      return anchors
        .map((anchor) => ({
          name: (anchor.textContent || '').trim().slice(0, 80),
          href: new URL(anchor.getAttribute('href'), location.origin).href,
        }))
        .filter((item) => /\/apps\/\d+/.test(item.href));
    })
    .catch(() => []);

  const unique = [...new Map(apps.map((item) => [item.href, item])).values()];

  if (unique.length === 0) {
    console.log('Nenhum link de app visível nesta tela.');
  } else {
    console.log('Apps visíveis:');
    for (const item of unique.slice(0, 20)) {
      console.log(`  - ${item.name || '(sem nome)'} → ${item.href}`);
    }
  }

  const exists = unique.some((item) =>
    item.name.toLowerCase().includes(args.appName.toLowerCase()),
  );
  console.log(
    exists
      ? `✓ App alvo "${args.appName}" já aparece na lista.`
      : `ℹ️ App alvo "${args.appName}" ainda não aparece; rode sem --dry-run para criá-lo.`,
  );
}

async function findApp(page, name) {
  const byName = page.getByText(name, { exact: true }).first();

  if (
    (await byName.count().catch(() => 0)) > 0 &&
    (await byName.isVisible().catch(() => false))
  ) {
    const link = page
      .getByRole('link', { name: new RegExp(escapeRegex(name), 'i') })
      .first();

    if (
      (await link.count().catch(() => 0)) > 0 &&
      (await link.isVisible().catch(() => false))
    ) {
      await link.click().catch(() => {});
    } else {
      await byName.click().catch(() => {});
    }

    await page.waitForURL(/\/apps\/\d+/, { timeout: 15000 }).catch(() => {});
    const id = appIdFromUrl(page.url());
    if (id) return id;
  }

  const href = await page
    .evaluate((appName) => {
      const target = appName.toLowerCase();
      const anchors = Array.from(document.querySelectorAll('a[href*="/apps/"]'));
      const hit = anchors.find((anchor) =>
        (anchor.textContent || '').toLowerCase().includes(target),
      );
      return hit ? new URL(hit.getAttribute('href'), location.origin).href : '';
    }, name)
    .catch(() => '');

  if (!href) return '';

  await page.goto(href, { waitUntil: 'domcontentloaded' }).catch(() => {});
  return appIdFromUrl(page.url());
}

async function createApp(page, args) {
  console.log(`\n[1/5] Criando o app "${args.appName}"…`);

  const opened = await clickVisible(page, /criar app|create app/i, { timeout: 8000 });

  if (!opened) {
    await manualStep(
      page,
      args,
      'Clique em "Criar app"/"Create app" e conclua o assistente até o painel do app.',
    );
  } else {
    await sleep(2500);

    if (!(await clickVisible(page, /^(outro|other)$/i, { timeout: 6000 }))) {
      await manualStep(
        page,
        args,
        'Selecione o caso de uso "Outro"/"Other" e avance até a escolha do tipo.',
      );
    }
    await clickVisible(page, /^(avançar|next)$/i, { timeout: 4000 });
    await sleep(1200);

    if (!(await clickVisible(page, /^(empresa|business)$/i, { timeout: 6000 }))) {
      await manualStep(
        page,
        args,
        'Selecione o tipo "Empresa"/"Business" e avance até o formulário de detalhes.',
      );
    }
    await clickVisible(page, /^(avançar|next)$/i, { timeout: 4000 });
    await sleep(1200);

    const filledName = await fillFirst(page, [/nome do app|app name/i, /nome/i], args.appName);
    const filledEmail =
      args.email !== '' &&
      (await fillFirst(
        page,
        [/e-?mail de contato|contact email/i, /e-?mail/i],
        args.email,
      ));

    if (!filledName || !filledEmail) {
      const missing = [
        filledName ? '' : 'nome do app',
        filledEmail ? '' : 'e-mail de contato',
      ]
        .filter(Boolean)
        .join(' e ');
      await manualStep(
        page,
        args,
        `Preencha ${missing} e clique em "Criar app"/"Create app".` +
          (filledEmail || args.email ? '' : ' Use --email para automatizar o e-mail.'),
      );
    } else {
      const submitted = await clickVisible(
        page,
        /^(criar app|create app|avançar|next)$/i,
        { timeout: 5000 },
      );
      if (!submitted) {
        await manualStep(page, args, 'Clique em "Criar app"/"Create app" para concluir.');
      }
    }

    // Confirmação de senha/2FA pode aparecer depois do clique.
    await sleep(3000);
  }

  await page.waitForURL(/\/apps\/\d+/, { timeout: 30000 }).catch(() => {});
  let id = appIdFromUrl(page.url());

  if (!id) {
    await manualStep(
      page,
      args,
      'Conclua a criação (inclusive eventual confirmação de senha/2FA) e abra o painel do app.',
    );
    await sleep(1500);
    id = appIdFromUrl(page.url());
  }

  if (!id) id = await findApp(page, args.appName);

  if (!id) {
    const file = await shot(page, args.artifacts, 'create-app-falhou');
    throw new Error(
      'Não foi possível confirmar a criação do app.' + (file ? ` Print: ${file}` : ''),
    );
  }

  console.log(`✓ App: ${id}`);
  return id;
}

// ---------------------------------------------------------------------------
// Produto Instagram e Business Login
// ---------------------------------------------------------------------------

function dialogLocator(page) {
  return page.getByRole('dialog').last();
}

async function dialogVisible(page) {
  const dialog = dialogLocator(page);
  return (await dialog.count().catch(() => 0)) > 0 && (await dialog.isVisible().catch(() => false));
}

async function clickDialogControl(page, regex, timeout = 3000) {
  const dialog = dialogLocator(page);
  const scope = (await dialog.count().catch(() => 0)) > 0 ? dialog : page;
  return clickVisible(scope, regex, { timeout });
}

async function describeInputs(scope) {
  return scope
    .locator('input, textarea')
    .evaluateAll((elements) =>
      elements.map((element, index) => {
        const attrs = ['name', 'id', 'placeholder', 'aria-label', 'data-testid']
          .map((name) => element.getAttribute(name) || '')
          .join(' ');
        let nearby = '';
        const labelledBy = element.getAttribute('aria-labelledby');
        if (labelledBy) {
          nearby = labelledBy
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent || '')
            .join(' ');
        }
        const container = element.closest('div, label, fieldset');
        nearby += ' ' + (container?.textContent || '').slice(0, 160);
        return {
          index,
          type: element.type || 'text',
          value: element.value || '',
          visible: Boolean(element.offsetWidth || element.offsetHeight || element.getClientRects().length),
          disabled: Boolean(element.disabled),
          meta: `${attrs} ${nearby}`.toLowerCase(),
        };
      }),
    )
    .catch(() => []);
}

function usableInputs(inputs) {
  const ignoredTypes = new Set(['hidden', 'checkbox', 'radio', 'file', 'submit', 'button']);
  return inputs.filter(
    (item) => item.visible && !item.disabled && !ignoredTypes.has(item.type),
  );
}

async function isInstagramSetupPage(page, timeout = 1200) {
  return Boolean(
    await firstMatch(
      [
        () => page.getByText(/business login settings|configurações de login empresarial/i),
        () =>
          page.getByText(
            /set up instagram business login|configurar o login empresarial do instagram/i,
          ),
        () => page.getByText(/generate access tokens|gerar tokens de acesso/i),
        () => page.getByText(/instagram app id/i),
      ],
      timeout,
    ),
  );
}

async function hasInstagramProduct(page, timeout = 3000) {
  return Boolean(
    await firstMatch(
      [
        () =>
          page.getByRole('link', {
            name: /api setup with instagram (?:login|business login)/i,
          }),
        () => page.getByText(/api setup with instagram (?:login|business login)/i),
      ],
      timeout,
    ),
  );
}

async function ensureInstagramProduct(page, appId, args) {
  console.log('\n[2/5] Adicionando o produto Instagram…');

  if (await isInstagramSetupPage(page, 4000)) return true;

  const dashboard = `https://developers.facebook.com/apps/${appId}/dashboard/`;
  if (
    !page.url().includes(`/apps/${appId}/dashboard`) &&
    !page.url().includes('/app-dashboard')
  ) {
    await page.goto(dashboard, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await sleep(2000);
  }

  if (!(await hasInstagramProduct(page, 2000))) {
    const clicked = await clickControlNearText(page, /^Instagram$/, /^(set up|configurar)$/i, 8000);

    if (clicked) {
      console.log('  ✓ Cliquei em "Set Up" do produto Instagram.');
      await sleep(3000);
    } else {
      console.log('  ℹ️ Card do Instagram sem botão "Set Up" (produto já pode estar adicionado).');
    }

    if (await dialogVisible(page)) {
      await clickDialogControl(page, /^(save|salvar|continue|continuar|done|concluir|ok)$/i);
      await sleep(1500);
    }
  } else {
    console.log('  ✓ Produto Instagram já está adicionado.');
  }

  if (!(await hasInstagramProduct(page, 3000)) && !(await isInstagramSetupPage(page))) {
    await manualStep(
      page,
      args,
      'Se o produto Instagram ainda não estiver adicionado, adicione-o (Set Up) e aguarde a página do produto carregar.',
    );
  }

  return true;
}

async function gotoInstagramSetup(page, appId, args) {
  if (await isInstagramSetupPage(page)) return true;

  const setupLinkRegex = /api setup with instagram (?:login|business login)/i;
  const setupLink = await firstMatch(
    [
      () => page.getByRole('link', { name: setupLinkRegex }),
      () => page.getByRole('button', { name: setupLinkRegex }),
      () => page.getByText(setupLinkRegex),
    ],
    4000,
  );

  if (setupLink) {
    await setupLink.click({ timeout: 6000 }).catch(() => {});
    await sleep(2500);
    if (await isInstagramSetupPage(page)) return true;
  }

  await clickVisible(page, /^Instagram$/, { timeout: 3000 });
  await sleep(1500);
  if (await isInstagramSetupPage(page)) return true;

  await clickVisible(
    page,
    /api setup with instagram (?:login|business login)|configuração da api com o login do instagram/i,
    { timeout: 4000 },
  );
  await sleep(2000);
  if (await isInstagramSetupPage(page)) return true;

  // Último recurso: tenta URLs conhecidas do produto Instagram.
  // A página real do produto é .../apps/<meta-app-id>/instagram-business/API-Setup/.
  for (const candidate of [
    `https://developers.facebook.com/apps/${appId}/instagram-business/API-Setup/`,
    `https://developers.facebook.com/apps/${appId}/instagram-business/api-setup/`,
    `https://developers.facebook.com/apps/${appId}/instagram-api/api-setup-with-instagram-login/`,
    `https://developers.facebook.com/apps/${appId}/instagram-api/`,
  ]) {
    await page.goto(candidate, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await sleep(2000);
    if (await isInstagramSetupPage(page)) return true;
  }

  await page
    .goto(`https://developers.facebook.com/apps/${appId}/dashboard/`, {
      waitUntil: 'domcontentloaded',
    })
    .catch(() => {});
  await sleep(1500);

  await manualStep(
    page,
    args,
    'No menu do app, abra o produto Instagram e a página "API setup with Instagram login".',
  );

  return isInstagramSetupPage(page);
}

async function openBusinessLoginSettings(page) {
  const control = await firstMatch(
    [
      () =>
        page.getByRole('button', {
          name: /business login settings|configurações de login empresarial/i,
        }),
      () =>
        page.getByRole('link', {
          name: /business login settings|configurações de login empresarial/i,
        }),
      () => page.getByText(/business login settings|configurações de login empresarial/i),
    ],
    5000,
  );

  if (!control) return false;

  await control.click({ timeout: 6000 }).catch(() => {});
  await sleep(1500);
  return true;
}

async function fillRedirectInDialog(page, args) {
  const dialog = dialogLocator(page);
  if ((await dialog.count().catch(() => 0)) === 0) return false;

  const inputs = usableInputs(await describeInputs(dialog));
  if (inputs.length === 0) return false;

  const hasOtherUrl = inputs.some(
    (item) =>
      /redirect|oauth/i.test(item.meta) &&
      item.value &&
      item.value.includes('http') &&
      !item.value.includes(args.redirectUri),
  );
  if (hasOtherUrl) {
    console.log('  ⚠️ Já existe outra URL cadastrada nesse campo; não vou sobrescrever.');
    return false;
  }

  const target =
    inputs.find((item) => /redirect|oauth/i.test(item.meta) && !item.value) ??
    inputs.find((item) => !item.value);
  if (!target) return false;

  const field = dialog.locator('input, textarea').nth(target.index);
  await field.fill(args.redirectUri).catch(() => {});
  console.log(`  ✓ Preenchi a Redirect URI (${args.redirectUri}).`);
  return true;
}

async function ensureRedirectUri(page, args) {
  console.log('\n[3/5] Configurando a Redirect URI do Business Login…');

  let configured = false;

  // (a) Popup "3. Set up Instagram business login"
  const section = await firstMatch(
    [
      () => page.getByText(/3\.\s*set up instagram business login/i),
      () => page.getByText(/3\.\s*configurar o login empresarial do instagram/i),
    ],
    2500,
  );

  if (section) {
    const button = section
      .locator('xpath=ancestor::*[.//button][1]')
      .getByRole('button', { name: /^(set up|configurar)$/i })
      .first();

    if (
      (await button.count().catch(() => 0)) > 0 &&
      (await button.isVisible().catch(() => false))
    ) {
      await button.click({ timeout: 6000 }).catch(() => {});
      await sleep(1500);
      if (await fillRedirectInDialog(page, args)) {
        await clickDialogControl(page, /^(save|salvar)$/i);
        await sleep(1500);
        configured = true;
      }
    }
  }

  // (b) Business login settings (OAuth Redirect URIs + App ID/Secret)
  const opened = await openBusinessLoginSettings(page);
  if (opened && (await dialogVisible(page))) {
    const inputs = usableInputs(await describeInputs(dialogLocator(page)));
    const already = inputs.some((item) => item.value.includes(args.redirectUri));

    if (!already) {
      if (await fillRedirectInDialog(page, args)) {
        await clickDialogControl(page, /^(add|adicionar)$/i, 1200);
        await sleep(800);
        await clickDialogControl(page, /^(save|salvar)$/i, 2500);
        await sleep(1500);
        configured = true;
      }
    } else {
      console.log('  ✓ Redirect URI já estava cadastrada nas configurações.');
      configured = true;
    }

    const after = usableInputs(await describeInputs(dialogLocator(page)));
    const present =
      after.some((item) => item.value.includes(args.redirectUri)) ||
      (await hasText(page, new RegExp(escapeRegex(args.redirectUri)), 1200));
    if (present) console.log('  ✓ Redirect URI confirmada na tela.');
    else console.log('  ⚠️ Não consegui confirmar a Redirect URI na tela.');
  }

  if (!configured) {
    await manualStep(
      page,
      args,
      `Cadastre a Redirect URI ${args.redirectUri} em "Set up Instagram business login" e em "Business login settings".`,
    );
  }
}

// ---------------------------------------------------------------------------
// Conta do Instagram e credenciais
// ---------------------------------------------------------------------------

async function extractCredentials(page) {
  const dialog = dialogLocator(page);
  const scope = (await dialog.count().catch(() => 0)) > 0 ? dialog : page;

  const reveal = await firstMatch(
    [
      () => scope.getByRole('button', { name: /^(show|mostrar|reveal|exibir)$/i }),
      () => scope.getByRole('link', { name: /^(show|mostrar|reveal|exibir)$/i }),
    ],
    800,
  );
  if (reveal) {
    await reveal.click().catch(() => {});
    await sleep(700);
  }

  const inputs = await describeInputs(scope);
  // O URL do painel usa o Meta App ID; o valor que vai no .env é o Instagram
  // App ID (client_id do OAuth), que é outro número. Nunca confunda os dois.
  const metaAppId = appIdFromUrl(page.url());
  let appId = '';
  let appSecret = '';

  const numericInputs = inputs
    .map((item) => ({ item, value: String(item.value || '').trim() }))
    .filter(
      ({ item, value }) =>
        /^\d{10,20}$/.test(value) && item.visible && value !== metaAppId,
    );

  // 1º: campo rotulado como Instagram App ID / ID do app do Instagram.
  const instagramLabeled = numericInputs.find(
    ({ item }) => /instagram/i.test(item.meta) && /\bid\b|\bapp\b/i.test(item.meta),
  );
  // 2º: qualquer campo numérico que não seja o Meta App ID e não diga "meta".
  const fallback = numericInputs.find(({ item }) => !/\bmeta\b/i.test(item.meta));
  appId = instagramLabeled?.value || fallback?.value || '';

  for (const item of inputs) {
    const value = String(item.value || '').trim();
    if (!appSecret && /^[a-f0-9]{32}$/i.test(value)) {
      appSecret = value;
    }
  }

  if (!appId || !appSecret) {
    const text = await scope.innerText().catch(() => '');

    if (!appId) {
      const match = /instagram app id[^\d]{0,40}(\d{10,20})/i.exec(text);
      if (match && match[1] !== metaAppId) appId = match[1];
    }
    if (!appSecret) {
      const match = /\b[a-f0-9]{32}\b/i.exec(text);
      if (match) appSecret = match[0];
    }
  }

  return { appId, appSecret };
}

function readEnvValues(filePath, keys) {
  const values = {};
  if (!fs.existsSync(filePath)) return values;

  const content = fs.readFileSync(filePath, 'utf8');
  for (const key of keys) {
    const match = new RegExp(`^${key}=(.*)$`, 'm').exec(content);
    values[key] = match ? match[1].trim().replace(/^['"]|['"]$/g, '') : '';
  }
  return values;
}

async function guideAccountAndCredentials(page, args) {
  console.log('\n[4/5] Conta do Instagram e credenciais do app…');

  const addAccount = await firstMatch(
    [
      () => page.getByRole('button', { name: /add account|adicionar conta/i }),
      () => page.getByRole('link', { name: /add account|adicionar conta/i }),
    ],
    1500,
  );

  if (addAccount) {
    console.log('  ℹ️ A conta do Instagram ainda não foi adicionada ao app.');
    if (args.interactive) {
      await pause(
        'Clique em "Add account", faça login com a conta profissional do Instagram (precisa ser pública) e pressione Enter quando o popup fechar.',
      );
    } else {
      console.log('  ⚠️ Adicione a conta manualmente (Add account) antes de gerar o token.');
    }
  }

  const envPath = path.join(PROJECT_ROOT, '.env');

  if (!(await dialogVisible(page))) await openBusinessLoginSettings(page);
  const creds = await extractCredentials(page);

  if (creds.appId) console.log(`  ✓ Instagram App ID: ${creds.appId}`);
  if (creds.appSecret) console.log(`  ✓ Instagram App Secret: ${maskSecret(creds.appSecret)}`);

  if (creds.appId && creds.appSecret && args.writeEnv) {
    upsertEnvFile(envPath, {
      IG_APP_ID: creds.appId,
      IG_APP_SECRET: creds.appSecret,
    });
    console.log(`  ✓ Gravados em ${path.relative(PROJECT_ROOT, envPath)} (ignorado pelo Git).`);
    return;
  }

  if (!creds.appId || !creds.appSecret) {
    console.log('  ⚠️ Não consegui ler App ID/Secret automaticamente nesta tela.');
  } else if (!args.writeEnv) {
    console.log('  ℹ️ Use --write-env para gravar App ID/Secret automaticamente no .env.');
  }

  const current = readEnvValues(envPath, ['IG_APP_ID', 'IG_APP_SECRET']);
  if (current.IG_APP_ID && current.IG_APP_SECRET) {
    console.log('  ✓ .env já tem IG_APP_ID e IG_APP_SECRET.');
    return;
  }

  if (!args.interactive) {
    console.log('  ⚠️ Preencha IG_APP_ID e IG_APP_SECRET no .env antes de rodar `npm run ig:token`.');
    return;
  }

  await pause(
    'Copie o Instagram App ID e o Instagram App Secret (em "Business login settings") ' +
      'para as linhas IG_APP_ID e IG_APP_SECRET do arquivo .env e pressione Enter.',
  );

  const after = readEnvValues(envPath, ['IG_APP_ID', 'IG_APP_SECRET']);
  if (after.IG_APP_ID && after.IG_APP_SECRET) {
    console.log('  ✓ .env preenchido.');
  } else {
    console.log('  ⚠️ Ainda faltam IG_APP_ID e/ou IG_APP_SECRET no .env.');
  }
}

// ---------------------------------------------------------------------------
// Fluxo principal
// ---------------------------------------------------------------------------

async function run(args) {
  console.log('Automação assistida do app Meta (Instagram Login)');
  console.log('O script não acessa suas credenciais: o login e o 2FA são manuais.\n');

  const session = await openSession(args);
  const { page } = session;

  try {
    page.setDefaultTimeout(8000);

    await page.goto(APPS_URL, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await waitUntilLoggedIn(page, args);

    if (args.dryRun) {
      await reportApps(page, args);
      return;
    }

    let appId = '';

    if (args.setupUrl) {
      console.log('\n[1/5] Abrindo a página de API Setup informada…');
      await page.goto(args.setupUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await sleep(2500);
      appId = args.metaAppId || appIdFromUrl(page.url()) || appIdFromUrl(args.setupUrl);
    } else if (args.metaAppId) {
      appId = args.metaAppId;
      console.log(`\n[1/5] Usando o app existente (Meta App ID ${appId}).`);
    } else {
      appId = await findApp(page, args.appName);
      if (appId) {
        console.log(`\n[1/5] App "${args.appName}" já existe: ${appId}`);
      } else {
        appId = await createApp(page, args);
      }
    }

    if (!appId) {
      throw new Error('Não foi possível descobrir o Meta App ID. Use --app-id ou --setup-url.');
    }

    await ensureInstagramProduct(page, appId, args);
    await gotoInstagramSetup(page, appId, args);
    await ensureRedirectUri(page, args);
    await guideAccountAndCredentials(page, args);

    console.log('\n[5/5] Concluído.');
    console.log('Próximos passos:');
    console.log('  1. npm run ig:token');
    console.log('  2. npm run ig:token -- --check');
    console.log('  3. npm run ig:token -- --github --env instagram');
  } finally {
    await session.close();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  await run(args);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`\n✖ ${error.message}\n`);
    process.exitCode = 1;
  });
}
