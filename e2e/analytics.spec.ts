import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
// @ts-expect-error módulo JS do build estático, sem tipos
import { buildEvents, generateEventSlug } from '../scripts/lib/events.mjs';

/**
 * GA4 (gtag.js) + Consent Mode v2 + page_view da SPA.
 *
 * O gtag.js é interceptado (nenhuma coleta real acontece): as asserções
 * verificam o snippet injetado no build e os comandos/eventos empurrados ao
 * dataLayer. A validação com cookies reais (_ga) acontece no GA4 DebugView ou
 * nos filtros de rede do navegador — ver docs/ANALYTICS_SETUP.md.
 */

const CONSENT_KEY = 'agenda-consent-v1';
const E2E_MEASUREMENT_ID = 'G-E2E000000';

interface PageViewEvent {
  page_location: string;
  page_path: string;
  page_title: string;
}

/** Comando gtag normalizado: `['event', 'page_view', { … }]`. */
type GtagCommand = [string, ...unknown[]];

async function seedConsent(
  page: Page,
  consent: { analytics: boolean; advertising: boolean } | null,
) {
  await page.addInitScript(
    ({ key, value }) => {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      // Suprime o convite de feedback (fluxo dedicado em feedback.spec.ts).
      localStorage.setItem(
        'agenda-feedback-v1',
        JSON.stringify({ shownAt: Date.now(), dismissedAt: Date.now() }),
      );
    },
    {
      key: CONSENT_KEY,
      value: consent
        ? JSON.stringify({ version: 2, ...consent, timestamp: new Date().toISOString() })
        : null,
    },
  );
}

async function mockGtag(page: Page) {
  await page.route('**/gtag/js*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
  );
}

/**
 * Comandos gtag chegam como `arguments` (array-like); normaliza para array e
 * descarta entradas que não sejam comandos.
 */
async function dataLayer(page: Page): Promise<GtagCommand[]> {
  const entries = await page.evaluate(() => {
    const dl = (window as unknown as { dataLayer?: unknown[] }).dataLayer ?? [];
    return dl.map((entry) =>
      entry && typeof entry === 'object' && '0' in entry
        ? Array.from(entry as unknown as ArrayLike<unknown>)
        : entry,
    );
  });

  return entries.filter(
    (entry): entry is GtagCommand => Array.isArray(entry) && typeof entry[0] === 'string',
  );
}

function commands(entries: GtagCommand[], name: string) {
  return entries.filter((entry) => entry[0] === name);
}

function consentCommands(entries: GtagCommand[], action: 'default' | 'update') {
  return commands(entries, 'consent').filter(
    (entry): entry is [string, string, Record<string, string>] =>
      entry[1] === action && !!entry[2] && typeof entry[2] === 'object',
  );
}

function configCommands(entries: GtagCommand[]) {
  return commands(entries, 'config').filter(
    (entry): entry is [string, string, Record<string, unknown>] =>
      entry[1] === E2E_MEASUREMENT_ID && !!entry[2] && typeof entry[2] === 'object',
  );
}

function pageViews(entries: GtagCommand[]): PageViewEvent[] {
  return commands(entries, 'event')
    .filter((entry) => entry[1] === 'page_view' && !!entry[2])
    .map((entry) => entry[2] as PageViewEvent);
}

test('snippet injeta Consent Mode default negado antes do gtag.js', async ({ page }) => {
  await mockGtag(page);
  await seedConsent(page, { analytics: false, advertising: false });
  await page.goto('/');

  await expect(page.locator('script#agenda-consent-default')).toHaveCount(1);
  const gtag = page.locator('script[src*="googletagmanager.com/gtag/js"]');
  await expect(gtag).toHaveCount(1);
  await expect(gtag).toHaveAttribute('async', '');
  await expect(page.locator('script[src*="googletagmanager.com/gtm.js"]')).toHaveCount(0);

  // Ordem no head: o consent default precisa preceder o gtag.js.
  const order = await page.evaluate(() => {
    const scripts = Array.from(document.head.querySelectorAll('script'));
    return {
      inline: scripts.findIndex((s) => s.id === 'agenda-consent-default'),
      gtag: scripts.findIndex((s) => s.src.includes('googletagmanager.com/gtag/js')),
    };
  });
  expect(order.inline).toBeGreaterThanOrEqual(0);
  expect(order.gtag).toBeGreaterThan(order.inline);

  const entries = await dataLayer(page);

  const defaults = consentCommands(entries, 'default');
  expect(defaults.length).toBeGreaterThanOrEqual(1);
  expect(defaults[0][2]).toMatchObject({
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  });

  // `js` sinaliza a inicialização; `set` e `config` desligam o page_view
  // automático — o `set` precisa vir antes do `js`, senão o Google tag envia o
  // page_view da carga inicial e ignora o parâmetro do `config`.
  expect(commands(entries, 'js').length).toBeGreaterThanOrEqual(1);
  const setters = commands(entries, 'set').filter((entry) => entry[1] === 'send_page_view');
  expect(setters.length).toBeGreaterThanOrEqual(1);
  expect(setters[0][2]).toBe(false);

  const setIndex = entries.findIndex((entry) => entry[0] === 'set' && entry[1] === 'send_page_view');
  const jsIndex = entries.findIndex((entry) => entry[0] === 'js');
  expect(setIndex).toBeGreaterThanOrEqual(0);
  expect(jsIndex).toBeGreaterThan(setIndex);

  const configs = configCommands(entries);
  expect(configs.length).toBeGreaterThanOrEqual(1);
  expect(configs[0][2]).toMatchObject({ send_page_view: false });
});

test('consentimento aceito libera analytics_storage e dispara page_view', async ({ page }) => {
  await mockGtag(page);
  await seedConsent(page, { analytics: true, advertising: false });
  await page.goto('/');

  await expect
    .poll(async () => pageViews(await dataLayer(page)).length)
    .toBeGreaterThanOrEqual(1);

  const entries = await dataLayer(page);
  const updates = consentCommands(entries, 'update');
  expect(updates.length).toBeGreaterThanOrEqual(1);
  expect(updates[updates.length - 1][2]).toMatchObject({
    analytics_storage: 'granted',
    ad_storage: 'denied',
  });

  const views = pageViews(entries);
  expect(views[0].page_path).toBe('/');
  expect(views[0].page_title).toBe(await page.title());

  // Um único page_view por rota: o automático está desligado e o StrictMode
  // não pode duplicar o envio.
  expect(views.filter((view) => view.page_path === '/')).toHaveLength(1);
});

test('navegação SPA dispara page_view com o título da rota de destino', async ({ page }) => {
  await mockGtag(page);
  await seedConsent(page, { analytics: true, advertising: false });
  await page.goto('/');
  await expect
    .poll(async () => pageViews(await dataLayer(page)).length)
    .toBeGreaterThanOrEqual(1);

  await page.locator('article a[href^="/evento/"]:visible').first().click();
  await page.waitForURL(/\/evento\//);
  await expect(page.locator('#detalhe-evento')).toBeVisible();

  await expect
    .poll(async () =>
      pageViews(await dataLayer(page)).some((v) => v.page_path.startsWith('/evento/')),
    )
    .toBe(true);

  const views = pageViews(await dataLayer(page));
  const details = views.filter((v) => v.page_path.startsWith('/evento/'));
  expect(details).toHaveLength(1);
  expect(details[0].page_title).toBe(await page.title());
});

test('recusa mantém analytics_storage negado; page_view segue para medição sem cookies', async ({
  page,
}) => {
  await mockGtag(page);
  await seedConsent(page, { analytics: false, advertising: false });
  await page.goto('/');

  await expect
    .poll(async () => pageViews(await dataLayer(page)).length)
    .toBeGreaterThanOrEqual(1);

  const updates = consentCommands(await dataLayer(page), 'update');
  expect(updates.length).toBeGreaterThanOrEqual(1);
  expect(updates[updates.length - 1][2]).toMatchObject({
    analytics_storage: 'denied',
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
  });
});

test('primeiro acesso: tudo negado até aceitar no banner', async ({ page }) => {
  await mockGtag(page);
  await seedConsent(page, null);
  await page.goto('/');

  await expect(page.getByRole('region', { name: 'Aviso de cookies' })).toBeVisible();

  const before = consentCommands(await dataLayer(page), 'update');
  expect(before.length).toBeGreaterThanOrEqual(1);
  expect(before[before.length - 1][2].analytics_storage).toBe('denied');

  await page.getByRole('button', { name: 'Aceitar todos' }).click();
  await expect
    .poll(async () => {
      const updates = consentCommands(await dataLayer(page), 'update');
      return updates[updates.length - 1][2].analytics_storage;
    })
    .toBe('granted');
});

/* Patrocínios: view_promotion / select_promotion / outbound_click. */

function eventCommands(entries: GtagCommand[], name: string) {
  return commands(entries, 'event')
    .filter((entry) => entry[1] === name && !!entry[2])
    .map((entry) => entry[2] as Record<string, string>);
}

/**
 * Substitui o cadastro de campanhas servido pelo Vite (módulo JSON) por uma
 * campanha de teste com o evento informado.
 */
async function mockSponsoredCampaign(page: Page, eventId: string) {
  const campaigns = [
    {
      id: 'e2e-campanha',
      sponsor: 'Patrocinador E2E',
      eventIds: [eventId],
      start: '2026-01-01',
      end: '2030-12-31',
    },
  ];
  await page.route('**/src/data/sponsored-campaigns.json*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `export default ${JSON.stringify(campaigns)};`,
    }),
  );
}

/** Id do primeiro evento da lista da home (o card que o teste vai patrocinar). */
async function firstListedEventId(page: Page): Promise<string> {
  await page.goto('/');
  const href = await page.locator('article a[href^="/evento/"]:visible').first().getAttribute('href');
  const slug = href!.replace(/^\/evento\//, '').replace(/\/$/, '');
  const event = (buildEvents() as Array<{ id: string; date: string; title: string }>).find(
    (candidate) => generateEventSlug(candidate.date, candidate.title) === slug,
  );
  expect(event, `evento ${slug} não encontrado em buildEvents`).toBeTruthy();
  return event!.id;
}

test('evento patrocinado: selo, view_promotion único e select_promotion', async ({ page }) => {
  await mockGtag(page);
  await seedConsent(page, { analytics: true, advertising: false });
  const eventId = await firstListedEventId(page);

  await mockSponsoredCampaign(page, eventId);
  await page.goto('/');

  const card = page.locator('article', { hasText: 'Patrocinado' }).first();
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByText('Patrocinado')).toBeVisible();

  await expect
    .poll(async () => eventCommands(await dataLayer(page), 'view_promotion').length)
    .toBeGreaterThanOrEqual(1);

  // Rolar de novo não repete a impressão do mesmo slot.
  await page.mouse.wheel(0, 2000);
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const views = eventCommands(await dataLayer(page), 'view_promotion');
  const listViews = views.filter((view) => view.creative_slot === 'list');
  expect(listViews).toHaveLength(1);
  expect(listViews[0]).toMatchObject({
    promotion_id: 'e2e-campanha',
    promotion_name: 'Patrocinador E2E',
  });

  await card.locator('a[href^="/evento/"]').first().click();
  await page.waitForURL(/\/evento\//);
  const selects = eventCommands(await dataLayer(page), 'select_promotion');
  expect(selects).toHaveLength(1);
  expect(selects[0]).toMatchObject({ promotion_id: 'e2e-campanha', creative_slot: 'list' });

  // Página do evento: selo e clique de saída com a campanha.
  await expect(page.locator('#detalhe-evento').getByText('Patrocinado').first()).toBeVisible();
  await page.context().route('https://www.google.com/**', (route) => route.abort());
  const popup = page.waitForEvent('popup');
  await page.locator('#detalhe-evento a', { hasText: 'Como chegar' }).first().click();
  await (await popup).close();
  const outbound = eventCommands(await dataLayer(page), 'outbound_click');
  expect(outbound.at(-1)).toMatchObject({ link_type: 'maps', promotion_id: 'e2e-campanha' });
});

test('recarregar a página não apaga impressões já contadas na sessão', async ({ page }) => {
  await mockGtag(page);
  await seedConsent(page, { analytics: true, advertising: false });
  const eventId = await firstListedEventId(page);
  await mockSponsoredCampaign(page, eventId);

  // Impressão de outro evento, contada antes desta carga da página.
  const previous = 'outra-campanha|outro-evento|list';
  await page.evaluate(
    (key) => sessionStorage.setItem('agenda:promotion-views', JSON.stringify([key])),
    previous,
  );

  const card = page.locator('article', { hasText: 'Patrocinado' }).first();
  const listViews = async () =>
    eventCommands(await dataLayer(page), 'view_promotion').filter(
      (view) => view.creative_slot === 'list',
    ).length;

  await page.goto('/');
  await card.scrollIntoViewIfNeeded();
  await expect.poll(listViews).toBe(1);
  const stored = await page.evaluate(
    () => JSON.parse(sessionStorage.getItem('agenda:promotion-views') ?? '[]') as string[],
  );
  expect(stored).toContain(previous);
  expect(stored.some((key) => key.startsWith('e2e-campanha|') && key.endsWith('|list'))).toBe(true);

  // O dataLayer recomeça vazio: qualquer view_promotion aqui seria repetida.
  await page.reload();
  await card.scrollIntoViewIfNeeded();
  await expect(card.getByText('Patrocinado')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await listViews()).toBe(0);
});

test('evento sem patrocínio: sem selo nem view_promotion; saída usa promotion_id (none)', async ({
  page,
}) => {
  await mockGtag(page);
  // Independe das campanhas reais cadastradas.
  await page.route('**/src/data/sponsored-campaigns.json*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: 'export default []' }),
  );
  await seedConsent(page, { analytics: true, advertising: false });
  await page.goto('/');
  await page.waitForTimeout(500);

  await expect(page.getByText('Patrocinado', { exact: true })).toHaveCount(0);
  expect(eventCommands(await dataLayer(page), 'view_promotion')).toHaveLength(0);

  await page.locator('article a[href^="/evento/"]:visible').first().click();
  await page.waitForURL(/\/evento\//);
  expect(eventCommands(await dataLayer(page), 'select_promotion')).toHaveLength(0);

  await page.context().route('https://www.google.com/**', (route) => route.abort());
  const popup = page.waitForEvent('popup');
  await page.locator('#detalhe-evento a', { hasText: 'Como chegar' }).first().click();
  await (await popup).close();
  const outbound = eventCommands(await dataLayer(page), 'outbound_click');
  expect(outbound.at(-1)).toMatchObject({ link_type: 'maps', promotion_id: '(none)' });
});
