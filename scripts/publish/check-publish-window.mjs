#!/usr/bin/env node

/**
 * Porteiro dos crons de publicação do Instagram (job `gate` do
 * publish-instagram.yml). Só leitura: consulta o estado e os runs recentes do
 * workflow e grava `run`, `reason` e `wait_seconds` em GITHUB_OUTPUT.
 *
 * Uso: node scripts/publish/check-publish-window.mjs --kind today|weekend [--now ISO]
 * Requer GH_TOKEN e GITHUB_REPOSITORY. Se a API falhar, sai com erro.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import { decideScheduledRun } from '../lib/publish-schedule.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const STATE_FILE = path.join(ROOT, 'src/data/instagram-posts.json');
// Cobre runs criados ontem que só começaram hoje.
const LOOKBACK_MS = 48 * 3600 * 1000;

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Defina ${name}.`);
  return value;
}

async function githubGet(pathname, params) {
  const base = process.env.GITHUB_API_URL || 'https://api.github.com';
  const url = `${base}/repos/${requireEnv('GITHUB_REPOSITORY')}/${pathname}?${new URLSearchParams(params)}`;
  const response = await fetch(url, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${requireEnv('GH_TOKEN')}`,
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status} em ${pathname}`);
  return response.json();
}

async function recentJobs(kind, now) {
  const since = new Date(now.getTime() - LOOKBACK_MS).toISOString().slice(0, 19);
  const { workflow_runs: runs } = await githubGet(`actions/workflows/publish-${kind}.yml/runs`, {
    created: `>=${since}Z`,
    per_page: '100',
  });

  const pages = await Promise.all(
    runs.map((run) =>
      // `all` inclui as tentativas anteriores de um run refeito.
      githubGet(`actions/runs/${run.id}/jobs`, { filter: 'all', per_page: '100' }),
    ),
  );
  return pages.flatMap((page) => page.jobs);
}

async function main() {
  const { values } = parseArgs({
    options: { kind: { type: 'string', default: '' }, now: { type: 'string' } },
  });
  const now = values.now ? new Date(values.now) : new Date();
  if (Number.isNaN(now.getTime())) throw new Error(`--now inválido: ${values.now}`);

  const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  // Fora da janela ou já publicado: decide sem consultar a API.
  let decision = decideScheduledRun({ kind: values.kind, now, state });
  if (decision.run) {
    const jobs = await recentJobs(values.kind, now);
    decision = decideScheduledRun({ kind: values.kind, now, state, jobs });
  }

  const waitSeconds = Math.ceil(decision.waitMs / 1000);
  const lines = `run=${decision.run}\nreason=${decision.reason}\nwait_seconds=${waitSeconds}\n`;
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, lines);
  process.stdout.write(lines);

  if (decision.reason === 'already-attempted') {
    console.log(
      '::notice::Já houve uma tentativa de publicação hoje. Se ela falhou, confira o Instagram e rode o workflow manualmente.',
    );
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
