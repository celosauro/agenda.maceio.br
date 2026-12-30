import { expect, test, type Page } from '@playwright/test';

/** Banner do Tábua de Marés: posição, link, acessibilidade e medição. */

test.beforeEach(async ({ page }) => {
  await page.route('**/gtag/js*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
  );
  await page.addInitScript(() => {
    localStorage.setItem(
      'agenda-consent-v1',
      JSON.stringify({
        version: 2,
        analytics: false,
        advertising: false,
        timestamp: new Date().toISOString(),
      }),
    );
    localStorage.setItem(
      'agenda-feedback-v1',
      JSON.stringify({ shownAt: Date.now(), dismissedAt: Date.now() }),
    );
  });
});

const banner = (page: Page) => page.getByRole('complementary', { name: 'Publicidade: Tábua de Marés' });

async function events(page: Page, name: string) {
  return page.evaluate((eventName) => {
    const layer = (window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [];
    return layer
      .filter((entry) => entry[0] === 'event' && entry[1] === eventName)
      .map((entry) => entry[2] as Record<string, string>);
  }, name);
}

test('fica acima da lista, identificado e com link seguro', async ({ page }) => {
  await page.goto('/');
  await expect(banner(page)).toBeVisible();
  await expect(banner(page).getByText('Publicidade', { exact: true })).toBeVisible();

  const link = banner(page).getByRole('link', { name: /maré/i });
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /sponsored/);
  await expect(link).toHaveAttribute('rel', /noopener/);
  const url = new URL((await link.getAttribute('href'))!);
  expect(url.origin).toBe('https://tabuademares.maceio.br');
  expect(url.searchParams.get('utm_source')).toBe('agenda-maceio');

  const bannerBox = (await banner(page).boundingBox())!;
  const listBox = (await page.getByRole('heading', { name: 'Próximos Eventos' }).boundingBox())!;
  expect(bannerBox.y + bannerBox.height).toBeLessThanOrEqual(listBox.y);
});

test('não aparece na busca nem na página do evento', async ({ page }) => {
  await page.goto('/?search=show');
  await expect(page.locator('#search-results')).toBeVisible();
  await expect(page.locator('a[href*="tabuademares"]')).toHaveCount(0);

  await page.goto('/');
  await page.locator('article a[href^="/evento/"]:visible').first().click();
  await expect(page.locator('#detalhe-evento')).toBeVisible();
  await expect(page.locator('a[href*="tabuademares"]')).toHaveCount(0);
});

test('conta uma visualização por sessão e o clique', async ({ page }) => {
  await page.context().route('https://tabuademares.maceio.br/**', (route) => route.abort());
  await page.goto('/');
  await banner(page).scrollIntoViewIfNeeded();
  await expect.poll(async () => (await events(page, 'banner_view')).length).toBe(1);

  const popup = page.waitForEvent('popup');
  await banner(page).getByRole('link').click();
  await (await popup).close();
  expect(await events(page, 'banner_click')).toEqual([
    { banner_id: 'tabua-de-mares', creative_slot: 'home' },
  ]);

  await page.reload();
  await banner(page).scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  expect(await events(page, 'banner_view')).toHaveLength(0);
});
