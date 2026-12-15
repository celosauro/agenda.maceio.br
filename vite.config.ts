import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Bootstrap inline do Consent Mode v2 + GA4 (gtag.js).
 *
 * O default negado precisa rodar ANTES do gtag.js para que nenhum hit dispare
 * com cookies sem consentimento. Visitantes recorrentes têm a escolha salva
 * restaurada aqui (mesmo padrão do script de tema no index.html).
 *
 * O page_view da carga inicial é desligado em duas camadas: `gtag('set',
 * 'send_page_view', false)` ANTES do `js` (o Google tag dispara o page_view na
 * inicialização e ignora o parâmetro passado só no `config`) e
 * `send_page_view: false` no `config`. O site envia o seu próprio a cada rota
 * (src/hooks/usePageMeta.ts → trackPageView).
 *
 * IMPORTANTE: `stored.version` deve acompanhar CONSENT_VERSION em
 * src/context/ConsentProvider.tsx (hoje 2).
 */
function analyticsBootstrap(measurementId: string): string {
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
      // Precisa vir ANTES de gtag('js'): o Google tag só respeita o
      // send_page_view aqui (no config ele é ignorado na inicialização).
      gtag('set', 'send_page_view', false);
      gtag('js', new Date());
      gtag('config', '${measurementId}', { send_page_view: false });
  `
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const adsenseClient = env.VITE_ADSENSE_CLIENT?.trim()
  const ga4IdRaw = env.VITE_GA4_ID?.trim()
  const ga4Id = ga4IdRaw && /^G-[A-Z0-9]+$/i.test(ga4IdRaw) ? ga4IdRaw : undefined

  // Data do build em America/Maceio. As páginas de coleção mostram "Atualizado
  // em ..." e o HTML estático usa a mesma data; sem o define a SPA ficaria com
  // uma data diferente (ou precisaria de outro fetch só para isso).
  const buildDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Maceio',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())

  if (mode === 'production' && !ga4Id) {
    console.warn(
      '\n[ga4] VITE_GA4_ID ausente ou inválido: nenhum snippet de medição será injetado.\n',
    )
  }

  return {
    define: {
      __BUILD_DATE__: JSON.stringify(buildDate),
    },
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
        // GA4 (gtag.js) + Consent Mode v2. Só injeta quando VITE_GA4_ID é válido.
        // A ordem dos tags é preservada: consent default + config antes do gtag.js.
        // As páginas estáticas de evento herdam o snippet porque o
        // generate-static-pages.mjs usa o dist/index.html como base.
        name: 'ga4-consent-snippet',
        transformIndexHtml(html) {
          if (!ga4Id) return html
          return {
            html,
            tags: [
              {
                tag: 'script',
                attrs: { id: 'agenda-consent-default' },
                injectTo: 'head',
                children: analyticsBootstrap(ga4Id),
              },
              {
                tag: 'script',
                attrs: {
                  async: true,
                  src: `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`,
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
