/**
 * O painel administrativo é só local: o servidor não acessa rede, shell, git
 * nem segredos, e grava somente na allowlist de JSONs de src/data/.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { ALLOWED_WRITE_FILES, writeJsonFiles } from '../../admin/server/repo.mjs';
import { createFixture } from './helpers.mjs';

const ADMIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'admin');
const SERVER = path.join(ADMIN, 'server');

const FORBIDDEN = [
  [/\bfetch\s*\(/, 'fetch()'],
  [/from\s+['"]node:(https?|http2|net|tls|dgram|dns|child_process|worker_threads)['"]/, 'módulo de rede/processo'],
  [/require\(\s*['"](node:)?(https?|net|child_process)['"]\s*\)/, 'require de rede/processo'],
  [/\.env\b/, 'arquivo .env'],
  [/process\.env\b/, 'variável de ambiente'],
  [/\bgit\b\s+(commit|push|add)/, 'comando git'],
  [/instagram-(api|auth|publish)|ga4-data|sponsor-(insights|report)|google-sheets/, 'integração externa'],
];

const ALLOWED_LIB_IMPORTS = new Set([
  'events.mjs',
  'highlights.mjs',
  'local-events.mjs',
  'sponsorship.mjs',
]);

function serverFiles() {
  return fs.readdirSync(SERVER).filter((file) => file.endsWith('.mjs'));
}

test('admin isolamento: servidor não usa rede, processos, git nem segredos', () => {
  for (const file of serverFiles()) {
    const source = fs.readFileSync(path.join(SERVER, file), 'utf8');
    for (const [pattern, label] of FORBIDDEN) {
      assert.doesNotMatch(source, pattern, `${file} não pode usar ${label}`);
    }
  }
});

test('admin isolamento: do repositório, o servidor só importa libs puras de dados', () => {
  for (const file of serverFiles()) {
    const source = fs.readFileSync(path.join(SERVER, file), 'utf8');
    for (const match of source.matchAll(/from\s+['"](\.\.\/\.\.\/lib\/[^'"]+)['"]/g)) {
      const lib = path.basename(match[1]);
      assert.ok(ALLOWED_LIB_IMPORTS.has(lib), `${file} importa ${match[1]}, fora da lista permitida`);
    }
  }
});

test('admin isolamento: allowlist de escrita só tem JSONs curados de src/data', () => {
  for (const file of ALLOWED_WRITE_FILES) {
    assert.match(file, /^src\/data\/[a-z-]+\.json$/);
  }
  for (const readOnly of ['src/data/instagram-events.json', 'src/data/sponsor-insights.json']) {
    assert.equal(ALLOWED_WRITE_FILES.has(readOnly), false, `${readOnly} é somente leitura`);
  }

  const fixture = createFixture();
  try {
    assert.throws(
      () => writeJsonFiles(fixture.root, { 'src/data/instagram-events.json': [] }),
      /não permitido/,
    );
    assert.throws(() => writeJsonFiles(fixture.root, { '../.env': {} }), /não permitido/);
  } finally {
    fixture.cleanup();
  }
});

test('admin isolamento: Vite escuta só em loopback e recusa CI', () => {
  const config = fs.readFileSync(path.join(ADMIN, 'vite.config.mjs'), 'utf8');
  assert.match(config, /host:\s*'127\.0\.0\.1'/);
  assert.match(config, /strictPort:\s*true/);
  assert.match(config, /process\.env\.CI \|\| process\.env\.GITHUB_ACTIONS/);
  const pkg = JSON.parse(fs.readFileSync(path.join(ADMIN, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.build, undefined, 'o painel não tem build publicável');
  assert.equal(pkg.scripts.preview, undefined, 'o painel não tem preview');
  assert.doesNotMatch(pkg.scripts.dev, /--host(?!\s+127\.0\.0\.1)/);
});

test('admin isolamento: nenhum workflow referencia ou sobe o painel', () => {
  const workflows = path.resolve(ADMIN, '..', '..', '.github', 'workflows');
  for (const file of fs.readdirSync(workflows)) {
    const source = fs.readFileSync(path.join(workflows, file), 'utf8');
    assert.doesNotMatch(source, /scripts\/admin|npm run admin/, `${file} não pode usar o painel`);
  }
});
