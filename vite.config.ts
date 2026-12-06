import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Bootstrap inline do Consent Mode v2 + GTM.
 *
 * O default negado precisa rodar ANTES do gtm.js para que nenhum tag dispare
 * com cookies sem consentimento. Visitantes recorrentes têm a escolha salva
 * restaurada aqui (mesmo padrão do script de tema no index.html).
 *
 * IMPORTANTE: `stored.version` deve acompanhar CONSENT_VERSION em
 * src/context/ConsentProvider.tsx (hoje 2).
 */
function consentBootstrap(): string {
  return `
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      gtag('consent', 'default', {
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        analytics_storage: 'denied',
        wait_for_update: 500
      });
      try {
        var stored = JSON.parse(localStorage.getItem('agenda-consent-v1') || 'null');
        if (stored && stored.version === 2) {
          gtag('consent', 'update', {
            ad_storage: stored.advertising ? 'granted' : 'denied',
            ad_user_data: stored.advertising ? 'granted' : 'denied',
            ad_personalization: stored.advertising ? 'granted' : 'denied',
            analytics_storage: stored.analytics ? 'granted' : 'denied'
          });
        }
      } catch (error) {
        // Storage bloqueado: o ConsentProvider envia o update ao montar.
      }
  `
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const adsenseClient = env.VITE_ADSENSE_CLIENT?.trim()
  const gtmIdRaw = env.VITE_GTM_ID?.trim()
  const gtmId = gtmIdRaw && /^GTM-[A-Z0-9]+$/i.test(gtmIdRaw) ? gtmIdRaw : undefined

  return {
    plugins: [
      react(),
      {
        // Meta de verificação de propriedade do site no AdSense.
        // Só é injetada quando VITE_ADSENSE_CLIENT está configurado.
        name: 'adsense-account-meta',
        transformIndexHtml(html) {
          if (!adsenseClient) return html
          return {
            html,
            tags: [
              {
                tag: 'meta',
                attrs: {
                  name: 'google-adsense-account',
                  content: adsenseClient,
                },
                injectTo: 'head',
              },
            ],
          }
        },
      },
      {
        // GTM (GA4) + Consent Mode v2. Só injeta quando VITE_GTM_ID é válido.
        // A ordem dos tags é preservada: consent default antes do gtm.js.
        // As páginas estáticas de evento herdam o snippet porque o
        // generate-static-pages.mjs usa o dist/index.html como base.
        name: 'gtm-consent-snippet',
        transformIndexHtml(html) {
          if (!gtmId) return html
          return {
            html,
            tags: [
              {
                tag: 'script',
                attrs: { id: 'agenda-consent-default' },
                injectTo: 'head',
                children: consentBootstrap(),
              },
              {
                tag: 'script',
                attrs: {
                  async: true,
                  src: `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtmId)}`,
                },
                injectTo: 'head',
              },
            ],
          }
        },
      },
    ],
    // Base URL para domínio personalizado (raiz)
    base: '/',
    build: {
      // Otimizações de build (usa esbuild por padrão)
      sourcemap: false,
    },
  }
})