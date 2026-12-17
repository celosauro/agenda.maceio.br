/**
 * Valida que o ícone de calendário do header mostra o dia atual e que ele
 * vira corretamente à meia-noite (inclusive virada de mês/ano), usando o
 * relógio virtual do Playwright.
 *
 * Uso:
 *   1. Em um terminal: npm run dev
 *   2. Em outro:       node scripts/marketing/validate-logo-day.mjs
 *
 * Variável opcional: BASE_URL (padrão http://127.0.0.1:5173)
 */
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:5173';
const DAY_SELECTOR = 'header svg text';

async function readDay(page) {
  return (await page.locator(DAY_SELECTOR).first().textContent())?.trim();
}

// [data/hora inicial, ms a avançar, dia esperado]
const cases = [
  ['2026-12-05T23:59:30', 61_000, '06'], // virada da meia-noite
  ['2026-12-09T12:00:00', 0, '09'], // zero à esquerda
  ['2026-01-31T23:59:30', 61_000, '01'], // virada de mês
  ['2026-12-31T23:59:30', 61_000, '01'], // virada de ano
];

const browser = await chromium.launch();
let failures = 0;

try {
  for (const [time, advance, expected] of cases) {
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.clock.install({ time: new Date(time) });
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.locator(DAY_SELECTOR).first().waitFor();

    const initial = await readDay(page);
    if (advance > 0) await page.clock.fastForward(advance);

    const actual = await readDay(page);
    const ok = actual === expected;
    if (!ok) failures += 1;

    const detail = advance > 0 ? ` (inicial: ${initial})` : '';
    console.log(
      `${ok ? 'PASS' : 'FAIL'} ${time} +${advance}ms -> esperado ${expected}, obtido ${actual}${detail}`,
    );

    await context.close();
  }
} finally {
  await browser.close();
}

process.exit(failures > 0 ? 1 : 0);
