import { defineConfig, devices } from '@playwright/test';

/**
 * Testes E2E mobile-first: um dispositivo por breakpoint crítico.
 * Roda contra o dev server existente (reuse) ou `npm run dev`.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    hasTouch: true,
    isMobile: true,
  },
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    port: 5173,
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: 'iphone-se-320', use: { ...devices['iPhone SE'], viewport: { width: 320, height: 568 } } },
    { name: 'iphone-13-390', use: devices['iPhone 13'] },
    { name: 'pixel-5-393', use: devices['Pixel 5'] },
    { name: 'ipad-mini-768', use: { ...devices['iPad Mini'], viewport: { width: 768, height: 1024 } } },
  ],
});
