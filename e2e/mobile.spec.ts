import { expect, test } from '@playwright/test';

/**
 * Guardrails mobile-first (uma suíte por obrigação do plano).
 * Rodam em 320/390/393/768 — o layout mobile vale até 1023px.
 */

test('sem overflow horizontal na home e no detalhe', async ({ page }) => {
  await page.goto('/');
  const sw = () => page.evaluate(() => document.documentElement.scrollWidth);
  const cw = () => page.evaluate(() => document.documentElement.clientWidth);
  expect(await sw()).toBeLessThanOrEqual(await cw());

  await page.locator('article a[href^="/evento/"]:visible').first().click();
  await page.waitForURL(/\/evento\//);
  expect(await sw()).toBeLessThanOrEqual(await cw());
});

test('nenhum alvo de toque < 44x44 (skip links fora — expandem no foco)', async ({ page }) => {
  await page.goto('/');
  const small = await page.evaluate(() => {
    const selector = 'a[href], button, input, select, textarea, [role="radio"], [role="tab"]';
    return Array.from(document.querySelectorAll(selector) as NodeListOf<HTMLElement>)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      })
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width < 44 || r.height < 44;
      })
      .map((el) => (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40));
  });
  expect(small).toEqual([]);
});

test('card mobile: imagem sem corte na proporção real e título alcançável', async ({ page }) => {
  await page.goto('/');
  // Opção B: moldura segue a proporção natural (object-contain, sem corte)
  const img = page.locator('article img:visible').first();
  const info = await img.evaluate((el: HTMLImageElement) => {
    const box = el.parentElement as HTMLElement;
    return {
      fit: getComputedStyle(el).objectFit,
      ratio: box.style.aspectRatio,
      w: el.naturalWidth,
      h: el.naturalHeight,
    };
  });
  expect(info.fit).toBe('contain');
  if (info.w && info.h) {
    expect(info.ratio).toBe(`${info.w} / ${info.h}`);
  }

  // O título fica abaixo da dobra com flyers 3:4 — mas é alcançável com scroll
  const firstTitle = page.locator('article h3:visible').first();
  await firstTitle.scrollIntoViewIfNeeded();
  await expect(firstTitle).toBeInViewport({ ratio: 0.5 });
});

test('sheet de filtros: abre, aplica e devolve o foco ao gatilho', async ({ page }) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: /Filtros/ });
  await trigger.click();

  const dialog = page.getByRole('dialog', { name: 'Filtros' });
  await expect(dialog).toBeVisible();

  await dialog.getByRole('radio', { name: 'Hoje' }).click();
  await dialog.getByRole('button', { name: /Ver \d+ evento/ }).click();

  await expect(dialog).toBeHidden();
  // Foco devolvido ao gatilho (teclado/leitor de tela)
  await expect(trigger).toBeFocused();
  // URL reflete o filtro
  await expect(page).toHaveURL(/date=today/);
});

test('página de detalhes: CTA "Como chegar" e "Calendário" presentes', async ({ page }) => {
  await page.goto('/');
  await page.locator('article a[href^="/evento/"]:visible').first().click();
  await page.waitForURL(/\/evento\//);

  await expect(page.getByRole('link', { name: /Como chegar/ }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Calendário/ }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Como chegar/ }).first()).toHaveAttribute(
    'href',
    /google\.com\/maps\/dir/,
  );
});

test('página de detalhes: imagem sem corte na proporção real (Opção B)', async ({ page }) => {
  await page.goto('/');
  await page.locator('article a[href^="/evento/"]:visible').first().click();
  await page.waitForURL(/\/evento\//);
  await page.waitForLoadState('networkidle');

  const info = await page.evaluate(() => {
    const img = document.querySelector('article img') as HTMLImageElement | null;
    if (!img) return null;
    const box = img.parentElement as HTMLElement;
    return {
      fit: getComputedStyle(img).objectFit,
      ratio: box.style.aspectRatio,
      w: img.naturalWidth,
      h: img.naturalHeight,
    };
  });

  expect(info).not.toBeNull();
  expect(info!.fit).toBe('contain');
  if (info!.w && info!.h) {
    expect(info!.ratio).toBe(`${info!.w} / ${info!.h}`);
  }
});

test('rota inexistente renderiza 404 (não página em branco)', async ({ page }) => {
  await page.goto('/rota-que-nao-existe');
  await expect(page.getByRole('heading', { name: /não encontrada/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /Voltar para a agenda/i })).toBeVisible();
});

test('estado vazio oferece recuperação ("Ver todos os eventos")', async ({ page }) => {
  await page.goto('/');
  await page.goto('/?search=zzz-nenhum-evento-zzz');
  const empty = page.getByRole('heading', { name: /Nenhum evento encontrado/ });
  await expect(empty).toBeVisible();
  const recover = page.getByRole('button', { name: /Ver todos os eventos/ });
  await expect(recover).toBeVisible();
  await recover.click();
  await expect(page).toHaveURL(/^[^?]*\/$/);
});

test('detalhes abre no topo e a volta retorna ao card de origem (header e rodapé)', async ({ page }) => {
  await page.goto('/');
  const firstLink = page.locator('article a[href^="/evento/"]:visible').first();
  const href = await firstLink.getAttribute('href');
  const slug = href?.split('/').pop();
  expect(slug, 'card deve apontar para /evento/<slug>').toBeTruthy();

  // Rola a lista antes de clicar: o detalhe não pode herdar essa posição.
  await page.evaluate(() => window.scrollTo(0, 200));

  await firstLink.click();
  await page.waitForURL(/\/evento\//);

  // Na ida: detalhe abre no topo, com o foco no container raiz
  await expect(page.locator('#detalhe-evento')).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator('#detalhe-evento')).toBeFocused();

  await page.getByRole('button', { name: /Voltar/ }).click();
  await page.waitForURL(/\/$/);

  // Na volta: foco no card de origem com o topo visível abaixo do header sticky
  const originCard = page.locator(`#evento-${slug}`);
  await expect(originCard).toBeFocused();
  const top = await originCard.evaluate((el) => el.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(top).toBeLessThanOrEqual(160);

  // Segundo caminho de volta: link do rodapé (navegação push) também restaura
  await originCard.locator('a[href^="/evento/"]').first().click();
  await page.waitForURL(/\/evento\//);
  await expect(page.locator('#detalhe-evento')).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await page.getByRole('link', { name: /Voltar para a agenda/ }).click();
  await page.waitForURL(/\/$/);
  await expect(page.locator(`#evento-${slug}`)).toBeFocused();
});

test('volta dos detalhes após reload (F5) restaura o card de origem', async ({ page }) => {
  await page.goto('/');
  const firstLink = page.locator('article a[href^="/evento/"]:visible').first();
  const href = await firstLink.getAttribute('href');
  const slug = href?.split('/').pop();
  expect(slug, 'card deve apontar para /evento/<slug>').toBeTruthy();

  await firstLink.click();
  await page.waitForURL(/\/evento\//);

  // F5 no detalhe: o tipo de navegação do documento vira 'reload' para toda a
  // sessão, mas a volta ainda deve restaurar o card de origem.
  await page.reload();
  await expect(page.locator('#detalhe-evento')).toBeVisible();

  await page.getByRole('button', { name: /Voltar/ }).click();
  await page.waitForURL(/\/$/);

  const originCard = page.locator(`#evento-${slug}`);
  await expect(originCard).toBeFocused();
  const top = await originCard.evaluate((el) => el.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(0);
  expect(top).toBeLessThanOrEqual(160);
});

test('volta dos detalhes: card paginado (além da 1ª página) é restaurado', async ({ page }) => {
  await page.goto('/');
  const loadMore = page.getByRole('button', { name: /Carregar mais/ });
  const hasLoadMore = await loadMore.isVisible().catch(() => false);
  test.skip(!hasLoadMore, 'A lista atual tem ≤12 eventos — roda quando existir paginação');

  await loadMore.click();

  // 13º card (primeiro da segunda página)
  const laterCard = page.locator('article[id^="evento-"]').nth(12);
  const id = await laterCard.getAttribute('id');
  const slug = id?.replace(/^evento-/, '');
  expect(slug).toBeTruthy();

  await laterCard.getByRole('link', { name: /Ver detalhes/ }).click();
  await page.waitForURL(/\/evento\//);

  await page.getByRole('button', { name: /Voltar/ }).click();
  await page.waitForURL(/\/$/);

  const originCard = page.locator(`#evento-${slug}`);
  await expect(originCard).toBeVisible();
  await expect(originCard).toBeFocused();
});
