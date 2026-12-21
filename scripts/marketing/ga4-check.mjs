#!/usr/bin/env node
/**
 * Confere a configuração do GA4 usada pelo relatório de patrocínio.
 *
 *   npm run ga4:check
 *
 * Só leitura. Mostra o e-mail da conta de serviço, nunca a chave ou o token.
 * Sai com código 1 se alguma etapa falhar. Ver docs/PATROCINIOS.md.
 */

import path from 'node:path';

import { loadLocalEnv, PROJECT_ROOT } from '../lib/env.js';
import { checkGa4Setup } from '../lib/ga4-check.mjs';

// Mesma ordem do sponsor:report: .env.local e depois .env.
loadLocalEnv(path.join(PROJECT_ROOT, '.env.local'));
loadLocalEnv();

const { email, ok, checks } = await checkGa4Setup();

if (email) console.log(`Conta de serviço: ${email}`);
for (const check of checks) {
  console.log(`${check.ok ? '✔' : '✖'} ${check.label}`);
  if (check.detail) console.log(`  ${check.detail}`);
  if (check.hint) console.log(`  → ${check.hint}`);
}
console.log(ok ? '\nGA4 pronto para o relatório.' : '\nPassos em docs/PATROCINIOS.md, Parte 1.');
process.exitCode = ok ? 0 : 1;
