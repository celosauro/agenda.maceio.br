import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const CONSENT_KEY = 'agenda-consent-v1';
const FEEDBACK_KEY = 'agenda-feedback-v1';

async function seedConsent(page: Page, suppressPrompt = false) {
  await page.addInitScript(
    ({ consentKey, feedbackKey, suppress }) => {
      localStorage.setItem(
        consentKey,
        JSON.stringify({
          version: 1,
          analytics: false,
          advertising: false,
          timestamp: new Date().toISOString(),
        }),
      );

      if (suppress) {
        localStorage.setItem(
          feedbackKey,
          JSON.stringify({ shownAt: Date.now(), dismissedAt: Date.now() }),
        );
      }
    },
    { consentKey: CONSENT_KEY, feedbackKey: FEEDBACK_KEY, suppress: suppressPrompt },
  );
}

test('convite abre o modal, carrega o iframe só depois e devolve o foco', async ({ page }) => {
  await page.clock.install();
  await seedConsent(page);
  await page.goto('/');
  await page.clock.fastForward(41_000);

  const prompt = page.getByRole('region', { name: 'Convite para enviar feedback' });
  await expect(prompt).toBeVisible();

  const googleRequestsBefore = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((entry) => /docs\.google\.com\/forms|forms\.gle/.test(entry.name)).length,
  );
  expect(googleRequestsBefore).toBe(0);

  await prompt.getByRole('button', { name: 'Enviar sugestão' }).click();

  const dialog = page.getByRole('dialog', { name: 'Sugestões e reclamações' });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Fechar formulário de feedback' }),
  ).toBeFocused();
  await expect(
    dialog.getByTitle('Formulário de sugestões e reclamações'),
  ).toHaveAttribute('src', /embedded=true/);

  const state = await page.evaluate((key) => {
    return JSON.parse(localStorage.getItem(key) || '{}') as { openedAt?: number };
  }, FEEDBACK_KEY);
  expect(typeof state.openedAt).toBe('number');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Enviar sugestão ou reclamação' }),
  ).toBeFocused();
});

test('botão persistente e link do rodapé abrem o mesmo modal', async ({ page }) => {
  await seedConsent(page, true);
  await page.goto('/');

  const launcher = page.getByRole('button', { name: 'Enviar sugestão ou reclamação' });
  await expect(launcher).toBeVisible();
  await launcher.click();

  const dialog = page.getByRole('dialog', { name: 'Sugestões e reclamações' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Fechar formulário de feedback' }).click();
  await expect(dialog).toBeHidden();
  await expect(launcher).toBeFocused();

  await page
    .getByRole('contentinfo')
    .getByRole('button', { name: 'Enviar sugestão' })
    .click();

  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Fechar formulário de feedback' }),
  ).toBeFocused();
});

test('convite não repete depois de abrir o formulário', async ({ page }) => {
  await page.clock.install();
  await seedConsent(page);
  await page.goto('/');
  await page.clock.fastForward(41_000);

  const prompt = page.getByRole('region', { name: 'Convite para enviar feedback' });
  await expect(prompt).toBeVisible();
  await prompt.getByRole('button', { name: 'Enviar sugestão' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Sugestões e reclamações' })).toBeHidden();

  await page.reload();
  await page.clock.fastForward(41_000);

  await expect(page.getByRole('region', { name: 'Convite para enviar feedback' })).toHaveCount(0);
});

test('“Agora não” dispensa o convite por 30 dias', async ({ page }) => {
  await page.clock.install();
  await seedConsent(page);
  await page.goto('/');
  await page.clock.fastForward(41_000);

  const prompt = page.getByRole('region', { name: 'Convite para enviar feedback' });
  await expect(prompt).toBeVisible();
  await prompt.getByRole('button', { name: 'Agora não' }).click();
  await expect(prompt).toHaveCount(0);

  const state = await page.evaluate((key) => {
    return JSON.parse(localStorage.getItem(key) || '{}') as { dismissedAt?: number };
  }, FEEDBACK_KEY);
  expect(typeof state.dismissedAt).toBe('number');

  await page.reload();
  await page.clock.fastForward(41_000);
  await expect(page.getByRole('region', { name: 'Convite para enviar feedback' })).toHaveCount(0);
});

test('convite aparece assim que o consentimento é decidido após o atraso', async ({ page }) => {
  await page.clock.install();
  await page.goto('/');

  await expect(page.getByRole('region', { name: 'Aviso de cookies' })).toBeVisible();

  await page.clock.fastForward(41_000);
  await expect(page.getByRole('region', { name: 'Convite para enviar feedback' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Aceitar todos' }).click();
  await expect(page.getByRole('region', { name: 'Convite para enviar feedback' })).toBeVisible();
});

test('sem consentimento não exibe convite nem botão flutuante', async ({ page }) => {
  await page.addInitScript(
    ({ consentKey, feedbackKey }) => {
      localStorage.removeItem(consentKey);
      localStorage.removeItem(feedbackKey);
    },
    { consentKey: CONSENT_KEY, feedbackKey: FEEDBACK_KEY },
  );

  await page.goto('/');

  await expect(page.getByRole('region', { name: 'Aviso de cookies' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Enviar sugestão ou reclamação' }),
  ).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Convite para enviar feedback' })).toHaveCount(0);
});
