import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

import { FULL_ROUNDS } from '../../lib/collection-plan.mjs';
import { MAX_PROFILES } from '../../lib/profile-sync.js';

const readText = (file) => fs.readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf-8');
const fetchWorkflow = readText('.github/workflows/fetch-instagram.yml');
const syncWorkflow = readText('.github/workflows/sync-profiles.yml');
const script = readText('scripts/apps-script/disparo-coleta.gs');

/** Trecho de um job, do nome até o próximo job. */
const job = (name) => fetchWorkflow.split(new RegExp(`^  ${name}:$`, 'm'))[1].split(/^ {2}\w+:$/m)[0];

test('crons: reserva da coleta entre 9h25 e 22h25 e perfis a cada 3 horas', () => {
  assert.match(fetchWorkflow, /cron: '25 0,1,12-23 \* \* \*'/);
  assert.match(syncWorkflow, /cron: '40 \*\/3 \* \* \*'/);
});

test('coleta, curadoria e merge só rodam quando há rodada', () => {
  for (const name of ['fetch', 'curated', 'merge']) {
    assert.match(job(name), /needs\.prepare\.outputs\.should_run == 'true'/, name);
    assert.match(job(name), /needs\.prepare\.outputs\.should_fetch != 'false'/, name);
  }
});

test('todo job lê a ponta da branch, não o commit de quando entrou na fila', () => {
  for (const name of ['prepare', 'fetch', 'curated', 'merge']) {
    assert.match(job(name), /ref: \$\{\{ github\.ref_name \}\}/, name);
  }
});

test('planejador roda antes de instalar dependências e o merge grava o estado', () => {
  const prepare = job('prepare');
  assert.ok(prepare.indexOf('plan-round.mjs') < prepare.indexOf('npm run test:fetch'));
  assert.match(job('merge'), /--round-plan scripts\/ingest\/round-plan\.json/);
  assert.match(job('merge'), /scripts\/ingest\/collection-state\.json/);
  assert.doesNotMatch(fetchWorkflow, /profile-chunks|375 minutes/);
});

test('orçamento do ciclo chega ao planejador, com US$ 16,20 como padrão', () => {
  assert.match(fetchWorkflow, /APIFY_CYCLE_BUDGET_USD: \$\{\{ vars\.APIFY_CYCLE_BUDGET_USD \|\| '16\.2' \}\}/);
});

test('cada lote recebe seu número e lê o conteúdo no plano da rodada', () => {
  assert.match(job('prepare'), /chunk_indexes: \$\{\{ steps\.plan\.outputs\.chunk_indexes \}\}/);
  assert.match(job('fetch'), /chunk: \$\{\{ fromJson\(needs\.prepare\.outputs\.chunk_indexes/);
  assert.doesNotMatch(fetchWorkflow, /outputs\.chunks|matrix\.chunk\./);

  // Executa o comando do passo com um npm que só mostra o que recebeu.
  const step = job('fetch').split('- name: Fetch Instagram posts (chunk)')[1].split('- name:')[0];
  const command = step
    .split(/^ {8}run: \|\n/m)[1]
    .replace(/^ {10}/gm, '')
    .replace('${{ inputs.dry_run }}', 'false');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-'));
  fs.writeFileSync(path.join(dir, 'npm'), '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o755 });
  const plan = path.join(dir, 'plan.json');
  const chunk = (profiles, retry) => ({ profiles, since: '2026-12-23T11:45:00.000Z', limit: 3, retry });
  fs.writeFileSync(plan, JSON.stringify({ chunks: [chunk(['x'], ['u1', 'u2']), chunk(['a', 'b'], [])] }));

  const run = (index) => {
    const result = spawnSync('bash', ['-e', '-c', command], {
      encoding: 'utf-8',
      env: {
        PATH: `${dir}:${path.dirname(process.execPath)}:${process.env.PATH}`,
        ROUND_PLAN: plan, CHUNK_INDEX: String(index), CHUNK_DIR: 'saida',
      },
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim().split('\n').slice(3);
  };
  const base = (profiles) => [
    '--detect', '--profiles', profiles, '--since', '2026-12-23T11:45:00.000Z', '--limit', '3', '--chunk-out', 'saida',
  ];
  assert.deepEqual(run(1), base('a,b'));
  assert.deepEqual(run(0), [...base('x'), '--retry', 'u1,u2']);
  fs.rmSync(dir, { recursive: true });
});

test('limite de perfis comporta a lista de 212 nos dois workflows e no código', () => {
  for (const workflow of [fetchWorkflow, syncWorkflow]) {
    assert.match(workflow, /MAX_PROFILES: \$\{\{ vars\.MAX_PROFILES \|\| '250' \}\}/);
  }
  assert.equal(MAX_PROFILES, 250);
});

test('execução que esperou na fila parte da versão atual da branch', () => {
  for (const workflow of [fetchWorkflow, syncWorkflow]) {
    const checkouts = workflow.split('uses: actions/checkout@').slice(1);
    assert.ok(checkouts.length > 0);
    for (const step of checkouts) {
      assert.match(step.split('- name:')[0], /ref: \$\{\{ github\.ref_name \}\}/);
    }
  }
});

test('entradas manuais não são interpoladas dentro dos comandos', () => {
  const commands = fetchWorkflow.split('\n').filter((line) => !/^\s*(\w+|-\s\w+):/.test(line));
  assert.doesNotMatch(commands.join('\n'), /\$\{\{\s*(inputs\.(since|origin)|matrix)/);
});

/** Executa o Apps Script com os serviços do Google simulados. */
function runScript({ hour, minute, last = null, status = 204 }) {
  const properties = { GITHUB_TOKEN: 'segredo', ...(last ? { ULTIMA_RODADA: last } : {}) };
  const requests = [];
  const context = {
    Utilities: {
      formatDate: (_date, zone, pattern) => {
        assert.equal(zone, 'America/Maceio');
        return { 'yyyy-MM-dd': '2026-12-23', H: String(hour), m: String(minute) }[pattern];
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (key) => properties[key] ?? null,
        setProperty: (key, value) => {
          properties[key] = value;
        },
      }),
    },
    UrlFetchApp: {
      fetch: (url, options) => {
        requests.push({ url, options });
        return { getResponseCode: () => status };
      },
    },
  };
  vm.createContext(context);
  vm.runInContext(script, context);
  return { run: () => context.verificarRodada(), properties, requests };
}

test('gatilho dispara uma vez por rodada, nos mesmos horários do planejador', () => {
  const fired = [];
  for (let hour = 0; hour < 24; hour += 1) {
    const app = runScript({ hour, minute: 3 });
    app.run();
    if (app.requests.length > 0) fired.push(hour);
  }
  assert.deepEqual(fired, FULL_ROUNDS);

  const repeated = runScript({ hour: 12, minute: 13, last: '2026-12-23T12' });
  repeated.run();
  assert.equal(repeated.requests.length, 0);

  const late = runScript({ hour: 12, minute: 25 });
  late.run();
  assert.equal(late.requests.length, 0);
});

test('gatilho chama o workflow certo e só registra a rodada se der certo', () => {
  const ok = runScript({ hour: 12, minute: 3 });
  ok.run();
  assert.match(
    ok.requests[0].url,
    /repos\/celosauro\/agenda\.maceio\.br\/actions\/workflows\/fetch-instagram\.yml\/dispatches$/,
  );
  assert.deepEqual(JSON.parse(ok.requests[0].options.payload), {
    ref: 'main',
    inputs: { origin: 'trigger' },
  });
  assert.equal(ok.properties.ULTIMA_RODADA, '2026-12-23T12');

  const failed = runScript({ hour: 12, minute: 3, status: 401 });
  assert.throws(failed.run, (error) => /401/.test(error.message) && !/segredo/.test(error.message));
  assert.equal(failed.properties.ULTIMA_RODADA, undefined);
});

test('nenhum token no código', () => {
  assert.doesNotMatch(script + fetchWorkflow, /ghp_|github_pat_/);
});
