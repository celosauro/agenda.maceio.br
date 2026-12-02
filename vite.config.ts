import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const adsenseClient = env.VITE_ADSENSE_CLIENT?.trim()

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
    ],
    // Base URL para domínio personalizado (raiz)
    base: '/',
    build: {
      // Otimizações de build (usa esbuild por padrão)
      sourcemap: false,
    },
  }
})
