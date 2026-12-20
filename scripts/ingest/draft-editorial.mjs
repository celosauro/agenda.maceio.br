/**
 * Gera rascunhos editoriais com o Gemini em output/editorial-drafts.json.
 *
 *   npm run draft:editorial -- --dry-run     lista os eventos, sem chamar a API
 *   npm run draft:editorial -- --limit 20    gera até 20 rascunhos (padrão 10)
 *   npm run draft:editorial -- --promote     publica os marcados "approved": true
 *
 * Revise cada texto antes de marcar como aprovado.
 */
import fs from 'node:fs';
import path from 'node:path';

import { loadLocalEnv, PROJECT_ROOT } from '../lib/env.js';
import { buildEvents, todayISO } from '../lib/events.mjs';
import {
  buildDraftPrompt,
  promoteApprovedDrafts,
  selectDraftCandidates,
} from '../lib/editorial-drafts.js';

const DRAFTS_PATH = path.join(PROJECT_ROOT, 'output', 'editorial-drafts.json');
const DESCRIPTIONS_PATH = path.join(PROJECT_ROOT, 'src', 'data', 'editorial-descriptions.json');

const readJson = (file, fallback) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback;

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const drafts = readJson(DRAFTS_PATH, {});

  if (args.includes('--promote')) {
    const result = promoteApprovedDrafts(drafts, readJson(DESCRIPTIONS_PATH, {}));
    if (!dryRun && result.promoted.length > 0) {
      writeJson(DESCRIPTIONS_PATH, result.descriptions);
      writeJson(DRAFTS_PATH, result.remaining);
    }
    console.log(`${result.promoted.length} texto(s) aprovado(s)${dryRun ? ' (dry-run)' : ' publicados'}.`);
    return;
  }

  const limitIndex = args.indexOf('--limit');
  const limit = limitIndex === -1 ? 10 : Number(args[limitIndex + 1]);
  if (!Number.isInteger(limit) || limit < 1) throw new Error('--limit precisa ser um inteiro positivo.');

  const candidates = selectDraftCandidates(buildEvents(PROJECT_ROOT), {
    today: todayISO(),
    drafts,
    limit,
  });

  if (dryRun) {
    for (const event of candidates) {
      console.log(`${event.date.slice(0, 10)}  ${event.title} — ${event.location}`);
    }
    console.log(`${candidates.length} evento(s) seriam enviados ao Gemini (dry-run).`);
    return;
  }

  loadLocalEnv();
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('Defina GEMINI_API_KEY para gerar rascunhos.');

  // Import tardio: o dry-run e o --promote funcionam sem o workspace instalado.
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

  for (const event of candidates) {
    const response = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts: [{ text: buildDraftPrompt(event) }] }],
      config: { temperature: 0.4 },
    });

    drafts[event.id] = {
      approved: false,
      title: event.title,
      date: event.date.slice(0, 10),
      sourceUrl: event.sourceUrl,
      caption: event.description,
      draft: (response.text || '').trim(),
    };
    // Grava a cada item para não perder o que já foi gerado se a API falhar.
    writeJson(DRAFTS_PATH, drafts);
    console.log(`✓ ${event.title}`);
  }

  console.log(`Rascunhos em ${path.relative(PROJECT_ROOT, DRAFTS_PATH)}.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
