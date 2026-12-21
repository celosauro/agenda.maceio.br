import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { createAdminApi } from './server/api.mjs';

/**
 * Painel administrativo LOCAL do Agenda Maceió.
 *
 * O Vite serve a UI e monta a API /api no mesmo processo. O servidor escuta só
 * em 127.0.0.1 e a API só lê/grava JSONs de src/data/ do checkout: não há
 * acesso à rede, ao GitHub, ao site publicado nem a segredos. Nada deste
 * workspace entra no build público. Ver docs/ADMIN_LOCAL.md.
 */
if (process.env.CI || process.env.GITHUB_ACTIONS) {
  throw new Error(
    '[admin] O painel administrativo é só para uso local e não roda em CI. Use `npm run admin` na sua máquina.',
  );
}

const ADMIN_ROOT = fileURLToPath(new URL('.', import.meta.url));
const REPO_NODE_MODULES = fileURLToPath(new URL('../../node_modules', import.meta.url));

function adminApiPlugin() {
  const api = createAdminApi();
  return {
    name: 'agenda-admin-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        api(req, res, next);
      });
    },
  };
}

export default defineConfig({
  root: ADMIN_ROOT,
  plugins: [react(), adminApiPlugin()],
  server: {
    host: '127.0.0.1',
    port: 4317,
    strictPort: true,
    open: false,
    // O navegador só recebe arquivos do próprio painel e das dependências.
    fs: { strict: true, allow: [ADMIN_ROOT, REPO_NODE_MODULES] },
  },
});
