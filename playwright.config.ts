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
    // Garante o snippet GA4 nos testes mesmo sem .env.local (ex.: CI).
    // O spec de analytics intercepta o gtag.js — nenhuma coleta real acontece.
    env: {
      VITE_GA4_ID: process.env.VITE_GA4_ID || 'G-E2E000000',
    },
  },
  projects: [
    // browserName fixado em chromium: o WSL local não tem as libs do WebKit
    // (GTK/GStreamer). A emulação de viewport/touch/DPR é mantida; validação
    // em WebKit/iOS real acontece no CI ou em dispositivo físico.
    { name: 'iphone-se-320', use: { ...devices['iPhone SE'], viewport: { width: 320, height: 568 }, browserName: 'chromium' } },
    { name: 'iphone-13-390', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
    { name: 'pixel-5-393', use: devices['Pixel 5'] },
    { name: 'ipad-mini-768', use: { ...devices['iPad Mini'], viewport: { width: 768, height: 1024 }, browserName: 'chromium' } },
  ],
});
