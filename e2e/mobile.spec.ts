import { expect, test, type Page } from '@playwright/test';

/**
 * Guardrails mobile-first (uma suíte por obrigação do plano).
 * Rodam em 320/390/393/768 — o layout mobile vale até 1023px.
 */

// O banner de consentimento é dispensado por padrão para os testes de layout;
// a interação com ele tem um teste dedicado no fim do arquivo.
test.beforeEach(async ({ page }) => {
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
    // Suprime o convite de feedback nos testes de layout/interação; o fluxo
    // dedicado está em feedback.spec.ts.
    localStorage.setItem(
      'agenda-feedback-v1',
      JSON.stringify({ shownAt: Date.now(), dismissedAt: Date.now() }),
    );
  });
});

/** Primeira palavra pesquisável do primeiro card visível (título do evento). */
async function firstVisibleEventTerm(page: Page): Promise<string> {
  const title = (await page.locator('article h3:visible').first().innerText()).trim();
  return title.match(/[\p{L}\p{N}]{3,}/u)?.[0] ?? 'evento';
}

/** Primeira palavra com acento entre os cards visíveis (para testar busca sem acento). */
async function firstAccentedEventTerm(page: Page): Promise<string | null> {
  await expect(page.locator('article h3:visible').first()).toBeVisible();
  const titles = await page.locator('article h3:visible').allInnerTexts();
  for (const title of titles) {
    const words = title.match(/[\p{L}\p{N}]{3,}/gu) ?? [];
    const accented = words.find(
      (word) => word !== word.normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
    );
    if (accented) return accented;
  }
  return null;
}

test('sem overflow horizontal na home e no detalhe', async ({ page }) => {
  await page.goto('/');
  const sw = () => page.evaluate(() => document.documentElement.scrollWidth);
  const cw = () => page.evaluate(() => document.documentElement.clientWidth);
  expect(await sw()).toBeLessThanOrEqual(await cw());

  await page.locator('article a[href^="/evento/"]:visible').first().click();
  await page.waitForURL(/\/evento\//);
  // A rota lazy mantém a home montada por alguns instantes; medir antes do
  // detalhe aparecer captura o scroll horizontal transitório do carrossel.
  await expect(page.locator('#detalhe-evento')).toBeVisible();
  expect(await sw()).toBeLessThanOrEqual(await cw());
});

test('nenhum alvo de toque < 44x44 (skip links fora — expandem no foco)', async ({ page }) => {
  await page.goto('/');
  // Espera a home lazy montar: medir antes deixaria passar alvos ainda ausentes.
  await expect(page.getByRole('heading', { name: 'Próximos Eventos' })).toBeVisible();

  const small = await page.evaluate(() => {
    const selector = 'a[href], button, input, select, textarea, [role="radio"], [role="tab"]';
    return Array.from(document.querySelectorAll(selector) as NodeListOf<HTMLElement>)
      .filter((el) => !el.classList.contains('skip-link'))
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

test('card mobile: moldura fixa 4:5, flyer sem corte e título alcançável', async ({ page }) => {
  await page.goto('/');
  // Moldura fixa 4:5 (mesma altura para qualquer flyer) com object-contain
  const img = page.locator('article img:visible').first();
  const info = await img.evaluate((el: HTMLImageElement) => {
    const box = el.closest('[data-event-image-frame]') as HTMLElement;
    const rect = box.getBoundingClientRect();
    return {
      fit: getComputedStyle(el).objectFit,
      ratio: box.style.aspectRatio,
      measured: rect.width / rect.height,
    };
  });
  expect(info.fit).toBe('contain');
  expect(info.ratio).toBe('4 / 5');
  expect(info.measured).toBeCloseTo(0.8, 2);

  // Cards da mesma lista têm molduras da mesma altura
  const heights = await page
    .locator('article [data-event-image-frame]:visible')
    .evaluateAll((frames) => frames.slice(0, 6).map((f) => Math.round(f.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);

  // O título fica abaixo da dobra com flyers 3:4 — mas é alcançável com scroll
  const firstTitle = page.locator('article h3:visible').first();
  await firstTitle.scrollIntoViewIfNeeded();
  await expect(firstTitle).toBeInViewport({ ratio: 0.5 });
});

test('carrossel de destaques: só fim de semana, proporção preservada e navegação', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');

  // A home é carregada em um chunk sob demanda: espera o conteúdo montar antes
  // de decidir se o carrossel existe (pode estar oculto sem curadoria).
  await expect(page.getByRole('heading', { name: 'Próximos Eventos' })).toBeVisible();

  const carousel = page.getByRole('region', { name: 'Eventos em destaque' });
  if ((await carousel.count()) === 0) {
    test.skip(true, 'Sem eventos no próximo fim de semana');
  }

  await expect(carousel).toBeVisible();

  // Sem label visível e posicionado antes do bloco de filtros. O H2 do
  // carrossel existe só para leitores de tela (heading-order).
  await expect(page.getByRole('heading', { name: /^Em destaque$/i })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Eventos em destaque' })).toHaveClass(/sr-only/);
  const beforeFilters = await page.evaluate(() => {
    const region = document.querySelector('[aria-roledescription="carrossel"]');
    const filters = document.querySelector('#event-filters');
    if (!region || !filters) return null;
    return Boolean(region.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(beforeFilters).toBe(true);

  // Só entram eventos de sexta a domingo, em ordem cronológica e no máximo 8.
  const slides = carousel.locator('[data-copy="1"]');
  const slideCount = await slides.count();
  expect(slideCount).toBeGreaterThan(0);
  expect(slideCount).toBeLessThanOrEqual(8);

  const dates = await slides.evaluateAll((nodes) =>
    nodes.map((node) => {
      const href = node.querySelector('a')?.getAttribute('href') ?? '';
      const match = href.match(/\/evento\/(\d{2})-(\d{2})-(\d{4})-/);
      return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
    }),
  );
  expect(dates.every(Boolean)).toBe(true);
  for (const date of dates) {
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    expect([0, 5, 6]).toContain(weekday);
  }
  expect([...dates].sort()).toEqual(dates);

  // O evento mais próximo é o slide ativo e o título da legenda.
  const firstTitle = (await slides.first().locator('a').getAttribute('aria-label'))!.replace(
    /^Ver detalhes de /,
    '',
  );
  await expect(carousel.locator('h3')).toHaveText(firstTitle);

  // O onLoad do flyer atualiza a proporção do slide e recentraliza; sob carga
  // (suíte completa) a imagem ainda pode estar carregando neste ponto.
  await expect
    .poll(async () =>
      carousel.evaluate((region) => {
        const rail = region.querySelector('[tabindex="0"]') as HTMLElement;
        const slide = rail.querySelector('[data-active="true"]') as HTMLElement;
        const img = slide.querySelector('img') as HTMLImageElement;
        const slideBox = slide.getBoundingClientRect();
        const railBox = rail.getBoundingClientRect();
        const ratioDelta =
          img.naturalWidth && img.naturalHeight
            ? Math.abs(slideBox.width / slideBox.height - img.naturalWidth / img.naturalHeight)
            : 1;
        const centerDelta = Math.abs(
          slideBox.left + slideBox.width / 2 - (railBox.left + railBox.width / 2),
        );
        return ratioDelta < 0.02 && centerDelta <= 2;
      }),
    )
    .toBe(true);

  const initial = await carousel.evaluate((region) => {
    const rail = region.querySelector('[tabindex="0"]') as HTMLElement;
    const slide = rail.querySelector('[data-active="true"]') as HTMLElement;
    const img = slide.querySelector('img') as HTMLImageElement;
    const slideBox = slide.getBoundingClientRect();
    const railBox = rail.getBoundingClientRect();
    return {
      centerDelta: Math.abs(slideBox.left + slideBox.width / 2 - (railBox.left + railBox.width / 2)),
      fit: getComputedStyle(img).objectFit,
      natural: [img.naturalWidth, img.naturalHeight] as const,
      box: [slideBox.width, slideBox.height] as const,
    };
  });

  expect(initial.centerDelta).toBeLessThanOrEqual(2);
  expect(initial.fit).toBe('contain');
  if (initial.natural[0] && initial.natural[1]) {
    expect(Math.abs(initial.box[0] / initial.box[1] - initial.natural[0] / initial.natural[1])).toBeLessThan(0.02);
  }

  // Um único destaque: não há setas, dots nem cópias para o loop.
  if (slideCount === 1) {
    await expect(carousel.locator('[data-copy="1"]')).toHaveCount(1);
    await expect(carousel.getByRole('button', { name: 'Destaque anterior' })).toHaveCount(0);
    await expect(carousel.getByRole('button', { name: 'Próximo destaque' })).toHaveCount(0);
    await expect(carousel.locator('[aria-label="Selecionar destaque"]')).toHaveCount(0);
    return;
  }

  // Formato circular: existe um card antes do primeiro slide.
  const hasPreviousCard = await carousel.evaluate((region) => {
    const active = region.querySelector('[data-active="true"]');
    return Boolean(active?.previousElementSibling?.querySelector('a[href^="/evento/"]'));
  });
  expect(hasPreviousCard).toBe(true);

  // Setas/dots navegam e o slide ativo acompanha.
  const prev = carousel.getByRole('button', { name: 'Destaque anterior' });
  const next = carousel.getByRole('button', { name: 'Próximo destaque' });
  const dots = carousel.locator('[aria-label="Selecionar destaque"] button');
  await expect(dots).toHaveCount(slideCount);
  await expect(carousel.locator('[aria-roledescription="slide"]')).toHaveCount(slideCount * 3);

  // Centraliza o carrossel para a seta não ficar atrás da barra fixa de
  // filtros. `force` porque o Playwright considera o rail (scroll horizontal)
  // como interceptador no viewport de 320px; o clique real do usuário atinge
  // a seta (validado com page.mouse.click no centro do botão).
  await carousel.evaluate((region) =>
    region.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }),
  );
  await prev.click({ force: true });
  const lastDot = dots.nth(slideCount - 1);
  await expect(lastDot).toHaveAttribute('aria-current', 'true');
  const lastTitle = (await lastDot.getAttribute('aria-label'))!.replace(/^Ir para /, '');
  await expect(carousel.locator('h3')).toHaveText(lastTitle);
  await expect(carousel.locator('[data-active="true"]')).toHaveCount(1);

  // Seguir a partir do último volta ao primeiro.
  await next.click({ force: true });
  await expect(dots.nth(0)).toHaveAttribute('aria-current', 'true');
  await next.click({ force: true });
  await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true');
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

test('filtros de categoria: faixa única e "Todas" limpa a seleção', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Filtros/ }).click();

  const dialog = page.getByRole('dialog', { name: 'Filtros' });
  const group = dialog.getByRole('group', { name: 'Explore por categoria' });
  await expect(group).toBeVisible();

  const chips = group.getByRole('button');
  const all = group.getByRole('button', { name: 'Todas as categorias' });
  await expect(all).toHaveAttribute('aria-pressed', 'true');

  // Todos os chips ficam na mesma linha; o restante é alcançado por rolagem.
  const tops = await chips.evaluateAll((buttons) =>
    buttons.map((button) => Math.round(button.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);

  const railOverflows = await group
    .locator('div[id]')
    .first()
    .evaluate((rail) => rail.scrollWidth > rail.clientWidth);
  expect(railOverflows).toBe(true);

  const samba = group.getByRole('button', { name: 'Samba', exact: true });
  await samba.click();
  await expect(samba).toHaveAttribute('aria-pressed', 'true');
  await expect(all).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => new URL(page.url()).searchParams.get('categories')).toBe('SAMBA');

  await all.click();
  await expect(samba).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => new URL(page.url()).searchParams.has('categories')).toBe(false);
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

test('página de detalhes: moldura fixa 4:5 com flyer sem corte', async ({ page }) => {
  await page.goto('/');
  await page.locator('article a[href^="/evento/"]:visible').first().click();
  await page.waitForURL(/\/evento\//);
  await page.waitForLoadState('networkidle');

  const info = await page.evaluate(() => {
    const img = document.querySelector('article img') as HTMLImageElement | null;
    if (!img) return null;
    const box = img.closest('[data-event-image-frame]') as HTMLElement | null;
    if (!box) return null;
    return {
      fit: getComputedStyle(img).objectFit,
      ratio: box.style.aspectRatio,
      backdropHidden: box.querySelector('[data-flyer-backdrop]')?.getAttribute('aria-hidden') ?? 'true',
    };
  });

  expect(info).not.toBeNull();
  expect(info!.fit).toBe('contain');
  expect(info!.ratio).toBe('4 / 5');
  expect(info!.backdropHidden).toBe('true');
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

test('busca: submit foca e rola para os resultados', async ({ page }) => {
  await page.goto('/');
  const input = page.getByRole('searchbox', { name: 'Buscar eventos' });
  const term = await firstVisibleEventTerm(page);

  await input.fill(term);
  await input.press('Enter');

  await expect(page).toHaveURL(new RegExp(`search=${encodeURIComponent(term)}`));
  const results = page.getByRole('region', { name: /Resultados para/ });
  await expect(results).toBeVisible();
  await expect(results).toBeFocused();
  await expect(page.getByRole('region', { name: 'Eventos em destaque' })).toHaveCount(0);

  // Regressão: o foco programático não deve pintar o outline global no contêiner.
  expect(await results.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');

  const { top, headerHeight } = await page.evaluate(() => {
    const section = document.querySelector('#search-results') as HTMLElement;
    const header = document.querySelector('header') as HTMLElement;
    return {
      top: section.getBoundingClientRect().top,
      headerHeight: header.getBoundingClientRect().height,
    };
  });
  expect(top).toBeGreaterThanOrEqual(0);
  expect(top).toBeLessThanOrEqual(headerHeight + 16);
});

test('busca: digitar filtra sem roubar o foco do campo', async ({ page }) => {
  await page.goto('/');
  const input = page.getByRole('searchbox', { name: 'Buscar eventos' });
  const term = await firstVisibleEventTerm(page);

  await input.fill(term);
  const results = page.getByRole('region', { name: /Resultados para/ });
  await expect(results).toBeVisible();
  await expect(input).toBeFocused();
  await expect(page.getByRole('region', { name: 'Eventos em destaque' })).toHaveCount(0);
});

test('busca direta pela URL já abre no modo resultados', async ({ page }) => {
  await page.goto('/?search=a');
  const results = page.getByRole('region', { name: /Resultados para/ });
  await expect(results).toBeVisible();
  await expect(results).not.toBeFocused();
  await expect(page.getByRole('region', { name: 'Eventos em destaque' })).toHaveCount(0);
});

test('busca ignora acentos: termo com e sem diacríticos retorna o mesmo total', async ({ page }) => {
  await page.goto('/');
  const term = await firstAccentedEventTerm(page);
  test.skip(!term, 'Nenhum termo acentuado visível para validar');

  const withoutAccent = term!.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  await page.goto(`/?search=${encodeURIComponent(term!)}`);
  const countWithAccent = await page.locator('#search-results-count').innerText();
  const resultsWithAccent = await page.locator('#search-results article').count();

  await page.goto(`/?search=${encodeURIComponent(withoutAccent)}`);
  const countWithoutAccent = await page.locator('#search-results-count').innerText();
  const resultsWithoutAccent = await page.locator('#search-results article').count();

  expect(countWithoutAccent).toBe(countWithAccent);
  expect(resultsWithoutAccent).toBe(resultsWithAccent);
});

test('limpar busca restaura a home e devolve o foco ao campo', async ({ page }) => {
  await page.goto('/?search=a');
  await page.locator('#search-results').getByRole('button', { name: 'Limpar busca' }).click();

  // O carrossel pode estar oculto quando não há eventos no fim de semana; a
  // lista de eventos é o conteúdo permanente da home.
  await expect(page.getByRole('heading', { name: 'Próximos Eventos' })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Buscar eventos' })).toBeFocused();
  await expect.poll(() => new URL(page.url()).searchParams.has('search')).toBe(false);
});

test('busca por local mostra o REX BAR e leva à página canônica', async ({ page }) => {
  await page.goto('/?search=rex');

  const results = page.locator('#search-results');
  // Resumo em linhas separadas: eventos e locais não disputam a mesma frase.
  await expect(results.locator('#search-results-count p')).toHaveText([
    /eventos? encontrados? em todas as datas/,
    /local.* encontrado/,
  ]);
  await expect(results.getByRole('heading', { name: 'Eventos encontrados' })).toBeVisible();

  const venues = page.getByRole('region', { name: 'Locais encontrados' });
  await expect(venues).toBeVisible();
  await expect(venues.getByRole('heading', { name: 'REX BAR' })).toBeVisible();
  await expect(venues.getByRole('link', { name: '@rexjazzbar' })).toHaveAttribute(
    'href',
    'https://www.instagram.com/rexjazzbar/',
  );

  await venues.getByRole('link', { name: 'Ver programação de REX BAR' }).click();
  await expect(page).toHaveURL(/\/locais\/rex-bar\/$/);
  await expect(page.getByRole('heading', { name: 'REX BAR em Maceió' })).toBeVisible();
});

test('cards de local mantêm a altura fixa mesmo com descrições diferentes', async ({ page }) => {
  await page.goto('/?search=teatro');

  const venues = page.getByRole('region', { name: 'Locais encontrados' });
  await expect(venues).toBeVisible();
  const cards = venues.locator('article');
  const count = await cards.count();
  test.skip(count < 2, 'A busca por "teatro" não retornou mais de um local');

  const heights = await cards.evaluateAll((nodes) =>
    nodes.map((node) => Math.round(node.getBoundingClientRect().height)),
  );
  expect(new Set(heights).size).toBe(1);
});

test('?local resolve alias, restringe os eventos e não é indexado', async ({ page }) => {
  await page.goto('/?local=rex');

  const view = page.locator('#venue-view');
  await expect(view.getByRole('heading', { name: 'REX BAR', level: 2 })).toBeVisible();
  await expect(view.getByRole('link', { name: 'REX BAR', exact: true }).first()).toHaveAttribute(
    'href',
    '/locais/rex-bar/',
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/locais\/rex-bar\/$/,
  );
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    ),
  ).toBe(false);
});

test('local com um evento usa a home como fallback (?local=<slug>)', async ({ page }) => {
  await page.goto('/?search=quintal');

  const venues = page.getByRole('region', { name: 'Locais encontrados' });
  await expect(venues.getByRole('heading', { name: 'Quintal da Hop' })).toBeVisible();
  const fallbackLink = venues.getByRole('link', { name: 'Ver eventos de Quintal da Hop' });
  test.skip(
    (await fallbackLink.count()) === 0,
    'Quintal da Hop passou a ter página canônica',
  );

  await fallbackLink.click();
  await expect(page).toHaveURL(/\/\?local=quintal-da-hop$/);
  await expect(
    page.locator('#venue-view').getByRole('heading', { name: 'Quintal da Hop', level: 2 }),
  ).toBeVisible();
});

test('?local desconhecido mostra estado vazio com recuperação', async ({ page }) => {
  await page.goto('/?local=nao-existe');

  await expect(page.getByRole('heading', { name: 'Local não encontrado' })).toBeVisible();
  await page.getByRole('button', { name: 'Ver todos os eventos' }).click();
  await expect(page).toHaveURL(/^[^?]*\/$/);
  await expect(page.getByRole('heading', { name: 'Próximos Eventos' })).toBeVisible();
});

test('filtros de data: quatro opções e Próximos 7 dias como padrão', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Filtros/ }).click();

  const dialog = page.getByRole('dialog', { name: 'Filtros' });
  const dateGroup = dialog.locator('[role="radiogroup"][aria-label="Filtrar por data"]');
  await expect(dateGroup).toBeVisible();
  await expect(dateGroup.getByRole('radio')).toHaveCount(4);
  await expect(dateGroup.getByRole('radio', { name: 'Hoje' })).toBeVisible();
  await expect(dateGroup.getByRole('radio', { name: 'Fim de semana' })).toBeVisible();
  await expect(
    dateGroup.getByRole('radio', { name: 'Próximos 7 dias' }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(dateGroup.getByRole('radio', { name: 'Qualquer data' })).toBeVisible();
  await expect(
    dateGroup.getByRole('radio', { name: /Amanhã|Semana que vem|Próximos 30 dias/ }),
  ).toHaveCount(0);
});

test('janela de 7 dias vazia oferece "Ver qualquer data"', async ({ page }) => {
  // 01/07/2026 fica antes do primeiro evento da base; a janela de 7 dias não
  // tem eventos, mas há eventos futuros, então o estado vazio deve oferecer a
  // saída para "Qualquer data" em vez de dizer que não há eventos cadastrados.
  await page.clock.setFixedTime(new Date('2026-07-01T15:00:00Z'));
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Nenhum evento encontrado' })).toBeVisible();
  await expect(page.getByText('Não há eventos nos próximos 7 dias.')).toBeVisible();

  await page.getByRole('button', { name: 'Ver qualquer data' }).click();
  await expect(page).toHaveURL(/date=all/);
  await expect(page.locator('article').first()).toBeVisible();
});

test('busca é um modo sem data: esconde o filtro e normaliza a URL', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?search=a&date=today');

  await expect(page.getByRole('region', { name: /Resultados para/ })).toBeVisible();
  await expect(page.getByText(/em todas as datas/)).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.has('date')).toBe(false);
  await expect(
    page.locator('[role="radiogroup"][aria-label="Filtrar por data"]'),
  ).toHaveCount(0);
});

test('busca remove a data e limpar volta ao padrão de 7 dias', async ({ page }) => {
  await page.goto('/?date=all');

  const input = page.getByRole('searchbox', { name: 'Buscar eventos' });
  await input.fill('a');
  await expect.poll(() => new URL(page.url()).searchParams.get('search')).toBe('a');
  await expect.poll(() => new URL(page.url()).searchParams.has('date')).toBe(false);

  await page.locator('#search-results').getByRole('button', { name: 'Limpar busca' }).click();
  await expect.poll(() => new URL(page.url()).searchParams.toString()).toBe('');

  await page.getByRole('button', { name: /Filtros/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Filtros' });
  await expect(
    dialog.getByRole('radio', { name: 'Próximos 7 dias' }),
  ).toHaveAttribute('aria-checked', 'true');
});

test('sheet mobile no modo busca não mostra o filtro de data', async ({ page }) => {
  await page.goto('/?search=a');
  await page.getByRole('button', { name: /Filtros/ }).click();

  const dialog = page.getByRole('dialog', { name: 'Filtros' });
  await expect(
    dialog.locator('[role="radiogroup"][aria-label="Filtrar por data"]'),
  ).toHaveCount(0);
  await expect(dialog.getByText('Explore por categoria')).toBeVisible();
});

test('busca no desktop: resultados vêm antes dos filtros', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?search=a');

  await expect(page.getByRole('heading', { name: 'Refinar busca' })).toBeVisible();
  const resultsBeforeFilters = await page.evaluate(() => {
    const results = document.querySelector('#search-results');
    const filters = document.querySelector('#event-filters');
    if (!results || !filters) return false;
    return Boolean(results.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(resultsBeforeFilters).toBe(true);
});

test('busca: volta dos detalhes restaura o card de origem', async ({ page }) => {
  await page.goto('/');
  const input = page.getByRole('searchbox', { name: 'Buscar eventos' });
  const term = await firstVisibleEventTerm(page);

  await input.fill(term);
  await input.press('Enter');
  await expect(page).toHaveURL(new RegExp(`search=${encodeURIComponent(term)}`));

  const resultLink = page.locator('#search-results article a[href^="/evento/"]:visible').first();
  await expect(resultLink).toBeVisible();
  const href = await resultLink.getAttribute('href');
  const slug = href?.replace(/\/$/, '').split('/').pop();
  expect(slug).toBeTruthy();

  await resultLink.click();
  await page.waitForURL(/\/evento\//);
  await page.getByRole('button', { name: /Voltar/ }).click();
  await page.waitForURL(new RegExp(`search=${encodeURIComponent(term)}`));

  await expect(page.locator(`#evento-${slug}`)).toBeFocused();
});

test('navegação SPA atualiza title/canonical e mostra links internos no detalhe', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/Agenda Maceió/);

  await page.locator('article a[href^="/evento/"]:visible').first().click();
  await page.waitForURL(/\/evento\//);
  await expect(page.locator('#detalhe-evento')).toBeVisible();

  await expect(page).toHaveTitle(/Maceió.*\| Agenda Maceió$/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/evento\/[^/]+\/$/,
  );
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: /Eventos relacionados|Próximos eventos/ }),
  ).toBeVisible();
});

test('detalhes abre no topo e a volta retorna ao card de origem (header e rodapé)', async ({ page }) => {
  await page.goto('/');
  const firstLink = page.locator('article a[href^="/evento/"]:visible').first();
  const href = await firstLink.getAttribute('href');
  const slug = href?.replace(/\/$/, '').split('/').pop();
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
  const slug = href?.replace(/\/$/, '').split('/').pop();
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

test('rodapé: landmarks, categoria e volta ao topo', async ({ page }) => {
  await page.goto('/');

  const footer = page.getByRole('contentinfo');
  await expect(footer).toBeVisible();

  // Navegação por ilhas nomeadas (leitor de tela consegue pular direto).
  await expect(footer.getByRole('navigation', { name: 'Explorar' })).toBeVisible();
  await expect(footer.getByRole('navigation', { name: 'Categorias de eventos' })).toBeVisible();
  await expect(footer.getByRole('heading', { level: 2, name: 'Categorias' })).toBeVisible();

  // Cada categoria aponta para uma landing page estática, não para query string.
  // O rótulo é curto ("Teatro"), sem repetir "em Maceió" a cada item da lista.
  await footer.getByRole('link', { name: 'Teatro', exact: true }).click();
  await expect(page).toHaveURL(/\/categorias\/teatro\/$/);
  await expect(page.getByRole('heading', { name: 'Teatro em Maceió' })).toBeVisible();

  // Voltar ao topo devolve scroll e foco para o início do conteúdo.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await footer.getByRole('button', { name: /Ir para o topo/ }).click();
  await expect(page.locator('#main-content')).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test('landing pages de data e categoria têm canonical próprio e conteúdo', async ({ page }) => {
  await page.goto('/eventos-hoje/');
  await expect(page.getByRole('heading', { name: 'Eventos hoje em Maceió' })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/eventos-hoje\/$/,
  );
  await expect(page.getByRole('heading', { name: /evento(s)? encontrado/ })).toBeVisible();

  await page.goto('/categorias/teatro/');
  await expect(page.getByRole('heading', { name: 'Teatro em Maceió' })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/categorias\/teatro\/$/,
  );

  await page.goto('/locais/arte-pajucara/');
  await expect(
    page.getByRole('heading', { name: 'Arte Pajuçara em Maceió' }),
  ).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/locais\/arte-pajucara\/$/,
  );

  // Alias antigo redireciona para a URL canônica do local.
  await page.goto('/locais/centro-cultural-arte-pajucara/');
  await expect(page).toHaveURL(/\/locais\/arte-pajucara\/$/);
  await expect(
    page.getByRole('heading', { name: 'Arte Pajuçara em Maceió' }),
  ).toBeVisible();
});

test('guias: hub lista os guias e cada página tem canonical próprio', async ({ page }) => {
  await page.goto('/guias/');
  await expect(
    page.getByRole('heading', { name: 'Guias da Agenda Maceió', level: 1 }),
  ).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/guias\/$/,
  );

  await page
    .getByRole('link', { name: /O que fazer em Maceió em dezembro de 2026/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/guias\/o-que-fazer-em-maceio-em-dezembro\/$/);
  await expect(
    page.getByRole('heading', {
      name: 'O que fazer em Maceió em dezembro de 2026',
      level: 1,
    }),
  ).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/guias\/o-que-fazer-em-maceio-em-dezembro\/$/,
  );

  // O guia volta para o hub pelo breadcrumb e mostra eventos futuros reais.
  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
  await expect(breadcrumb.getByRole('link', { name: 'Guias' })).toHaveAttribute(
    'href',
    '/guias/',
  );
  await expect(
    page.getByRole('heading', { name: 'Próximos eventos para programar' }),
  ).toBeVisible();
});

test('categorias de ritmo têm página própria e cross-link com dança', async ({ page }) => {
  await page.goto('/categorias/forro/');
  await expect(page.getByRole('heading', { name: 'Forró em Maceió' })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    /\/categorias\/forro\/$/,
  );

  const related = page.getByRole('complementary', { name: 'Veja também' });
  await expect(related).toBeVisible();
  await expect(
    related.getByRole('navigation', { name: 'Links relacionados' }).getByRole('link'),
  ).toHaveAttribute('href', /^\/categorias\/danca\//);

  await page.goto('/categorias/danca/');
  const danceRelated = page.getByRole('complementary', { name: 'Veja também' });
  await expect(danceRelated.getByRole('link', { name: 'Samba', exact: true })).toHaveAttribute(
    'href',
    '/categorias/samba/',
  );
  await expect(danceRelated.getByRole('link', { name: 'Pagode', exact: true })).toHaveAttribute(
    'href',
    '/categorias/pagode/',
  );
  await expect(danceRelated.getByRole('link', { name: 'Forró', exact: true })).toHaveAttribute(
    'href',
    '/categorias/forro/',
  );

  await page.goto('/categorias/pagode/');
  await expect(page.getByRole('heading', { name: 'Pagode em Maceió' })).toBeVisible();
});

test('volta dos detalhes restaura o card com filtro ativo na URL', async ({ page }) => {
  await page.goto('/?date=all');

  const card = page.locator('article[id^="evento-"]').first();
  const slug = (await card.getAttribute('id'))?.replace(/^evento-/, '');
  expect(slug).toBeTruthy();

  await card.locator('a[href^="/evento/"]').first().click();
  await page.waitForURL(/\/evento\//);

  await page.getByRole('button', { name: /Voltar/ }).click();
  await page.waitForURL(/date=all/);
  await expect(page.locator(`#evento-${slug}`)).toBeFocused();
});

test('rodapé compartilhado: aparece também no detalhe e no 404', async ({ page }) => {
  await page.goto('/');
  await page.locator('article a[href^="/evento/"]:visible').first().click();
  await page.waitForURL(/\/evento\//);

  const detailFooter = page.getByRole('contentinfo');
  await expect(detailFooter.getByRole('link', { name: 'agenda Maceió — ir para o início' })).toBeVisible();
  await expect(detailFooter.getByRole('link', { name: /Voltar para a agenda/ })).toBeVisible();

  await page.goto('/rota-que-nao-existe');
  await expect(
    page.getByRole('contentinfo').getByRole('link', { name: 'Cinema', exact: true }),
  ).toBeVisible();
});

test('banner de cookies: recusar, revisar e salvar preferências', async ({ page }) => {
  // Remove a decisão gravada pelo beforeEach para exercitar o primeiro acesso.
  await page.addInitScript(() => localStorage.removeItem('agenda-consent-v1'));
  await page.goto('/');

  const banner = page.getByRole('region', { name: 'Aviso de cookies' });
  await expect(banner).toBeVisible();

  await banner.getByRole('button', { name: 'Recusar não essenciais' }).click();
  await expect(banner).toBeHidden();

  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('agenda-consent-v1') || '{}'),
  );
  expect(saved.advertising).toBe(false);
  expect(saved.analytics).toBe(false);

  await page
    .getByRole('contentinfo')
    .getByRole('button', { name: 'Preferências de cookies' })
    .click();

  const dialog = page.getByRole('dialog', { name: 'Preferências de cookies' });
  await expect(dialog).toBeVisible();

  const advertising = dialog.getByRole('switch', { name: 'Publicidade' });
  await expect(advertising).toHaveAttribute('aria-checked', 'false');
  await advertising.click();
  await expect(advertising).toHaveAttribute('aria-checked', 'true');

  await dialog.getByRole('button', { name: 'Salvar preferências' }).click();
  await expect(dialog).toBeHidden();

  const updated = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('agenda-consent-v1') || '{}'),
  );
  expect(updated.advertising).toBe(true);
  expect(updated.analytics).toBe(false);
});

test('slot de anúncio mostra prévia em desenvolvimento e não carrega AdSense', async ({ page }) => {
  await page.goto('/');

  const preview = page.locator('[data-ad-preview="true"]').first();
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('Espaço reservado para anúncio');
  await expect(page.getByText('Prévia local', { exact: true }).first()).toBeVisible();

  // Em dev, nenhum bloco real do AdSense deve ser montado nem o script baixado.
  await expect(page.locator('ins.adsbygoogle')).toHaveCount(0);
  const adRequests = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((entry) => entry.name.includes('pagead2.googlesyndication.com')).length,
  );
  expect(adRequests).toBe(0);
});

test('o filtro oferece a categoria Natal mesmo sem eventos', async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Filtros/ }).click();

  const dialog = page.getByRole("dialog", { name: "Filtros" });
  await expect(dialog.getByRole("button", { name: "Natal", exact: true })).toBeVisible();
});

test('a categoria Gospel tem filtro e página própria', async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Filtros/ }).click();
  const dialog = page.getByRole("dialog", { name: "Filtros" });
  await expect(dialog.getByRole("button", { name: "Gospel", exact: true })).toBeVisible();

  await page.goto("/categorias/gospel/");
  await expect(page.getByRole("heading", { level: 1, name: "Gospel em Maceió" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
