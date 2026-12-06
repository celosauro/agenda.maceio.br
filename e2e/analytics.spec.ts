import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * GTM + Consent Mode v2 + page_view da SPA.
 *
 * O gtm.js é interceptado (nenhum container real roda): as asserções verificam
 * o snippet injetado no build e os comandos/eventos empurrados ao dataLayer.
 * A validação com cookies reais (_ga) acontece no GA4 DebugView/Tag Assistant
 * — ver docs/GTM_GA4_SETUP.md.
 */

const CONSENT_KEY = 'agenda-consent-v1';

interface PageViewEvent {
  event: string;
  page_location: string;
  page_path: string;
  page_title: string;
}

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

async function mockGtm(page: Page) {
  await page.route('**/gtm.js*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
  );
}

/** Comandos gtag chegam como `arguments` (array-like); normaliza para array. */
async function dataLayer(page: Page): Promise<unknown[]> {
  return page.evaluate(() => {
    const dl = (window as unknown as { dataLayer?: unknown[] }).dataLayer ?? [];
    return dl.map((entry) =>
      entry && typeof entry === 'object' && '0' in entry
        ? Array.from(entry as unknown as ArrayLike<unknown>)
        : entry,
    );
  });
}

function consentCommands(entries: unknown[], action: 'default' | 'update') {
  return entries.filter(
    (entry): entry is [string, string, Record<string, string>] =>
      Array.isArray(entry) && entry[0] === 'consent' && entry[1] === action,
  );
}

function pageViews(entries: unknown[]): PageViewEvent[] {
  return entries.filter(
    (entry): entry is PageViewEvent =>
      !!entry &&
      typeof entry === 'object' &&
      !Array.isArray(entry) &&
      (entry as { event?: string }).event === 'page_view',
  );
}

test('snippet injeta Consent Mode default negado antes do gtm.js', async ({ page }) => {
  await mockGtm(page);
  await seedConsent(page, { analytics: false, advertising: false });
  await page.goto('/');

  await expect(page.locator('script#agenda-consent-default')).toHaveCount(1);
  const gtm = page.locator('script[src*="googletagmanager.com/gtm.js"]');
  await expect(gtm).toHaveCount(1);
  await expect(gtm).toHaveAttribute('async', '');

  // Ordem no head: o consent default precisa preceder o container.
  const order = await page.evaluate(() => {
    const scripts = Array.from(document.head.querySelectorAll('script'));
    return {
      inline: scripts.findIndex((s) => s.id === 'agenda-consent-default'),
      gtm: scripts.findIndex((s) => s.src.includes('googletagmanager.com/gtm.js')),
    };
  });
  expect(order.inline).toBeGreaterThanOrEqual(0);
  expect(order.gtm).toBeGreaterThan(order.inline);

  const defaults = consentCommands(await dataLayer(page), 'default');
  expect(defaults.length).toBeGreaterThanOrEqual(1);
  expect(defaults[0][2]).toMatchObject({
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  });
});

test('consentimento aceito libera analytics_storage e dispara page_view', async ({ page }) => {
  await mockGtm(page);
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
});

test('navegação SPA dispara page_view com o título da rota de destino', async ({ page }) => {
  await mockGtm(page);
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

  const detail = pageViews(await dataLayer(page)).find((v) =>
    v.page_path.startsWith('/evento/'),
  );
  expect(detail).toBeTruthy();
  expect(detail?.page_title).toBe(await page.title());
});

test('recusa mantém analytics_storage negado; page_view segue para medição sem cookies', async ({
  page,
}) => {
  await mockGtm(page);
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
  await mockGtm(page);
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