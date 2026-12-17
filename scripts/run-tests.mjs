#!/usr/bin/env node

/**
 * Executa os testes de um domínio (ver scripts/test-suites.json).
 *
 * `all` roda a união de todas as suítes e falha se algum scripts/test-*.mjs
 * ficar fora do manifesto, garantindo que `npm test` continue sendo o gate
 * completo mesmo com as pipelines rodando apenas a própria suíte.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS_DIR = path.join(ROOT, 'scripts');
const SUITES_FILE = path.join(SCRIPTS_DIR, 'test-suites.json');

function fail(message) {
  console.error(`\n[testes] ${message}\n`);
  process.exit(1);
}

const suites = JSON.parse(fs.readFileSync(SUITES_FILE, 'utf8'));
const requested = process.argv.slice(2);
const names = requested.length > 0 ? requested : ['all'];

const knownFiles = new Set(
  fs
    .readdirSync(SCRIPTS_DIR)
    .filter((entry) => /^test-.*\.mjs$/.test(entry)),
);

for (const [suiteName, files] of Object.entries(suites)) {
  if (!Array.isArray(files) || files.length === 0) {
    fail(`suíte "${suiteName}" vazia ou inválida em scripts/test-suites.json`);
  }

  for (const file of files) {
    if (!knownFiles.has(file)) {
      fail(`suíte "${suiteName}" aponta para arquivo inexistente: scripts/${file}`);
    }
  }
}

const allFiles = [];
const seen = new Set();
for (const files of Object.values(suites)) {
  for (const file of files) {
    if (seen.has(file)) continue;
    seen.add(file);
    allFiles.push(file);
  }
}

const unassigned = [...knownFiles].filter((file) => !seen.has(file)).sort();
if (unassigned.length > 0) {
  fail(
    `testes fora de scripts/test-suites.json: ${unassigned.map((file) => `scripts/${file}`).join(', ')}`,
  );
}

const selected = [];
for (const name of names) {
  if (name === 'all') {
    for (const file of allFiles) {
      if (!selected.includes(file)) selected.push(file);
    }
    continue;
  }

  const files = suites[name];
  if (!files) {
    fail(`suíte desconhecida: "${name}" (disponíveis: ${[...Object.keys(suites), 'all'].join(', ')})`);
  }

  for (const file of files) {
    if (!selected.includes(file)) selected.push(file);
  }
}

if (selected.length === 0) fail('nenhum teste selecionado');

const result = spawnSync(process.execPath, ['--test', ...selected.map((file) => `scripts/${file}`)], {
  cwd: ROOT,
  env: process.env,
  stdio: 'inherit',
});

if (result.error) {
  fail(result.error.message);
}

process.exit(result.status ?? 1);
