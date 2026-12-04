/**
 * Carrega variáveis de um arquivo .env local sem sobrescrever env já definidas.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.join(__dirname, '..', '..');

/**
 * Verifica se um JSON está completo, ignorando chaves dentro de strings.
 */
function isBalancedJson(text) {
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (const char of text) {
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }

    if (char === '"') inString = true;
    else if (char === '{' || char === '[') depth += 1;
    else if (char === '}' || char === ']') depth -= 1;
  }

  return depth === 0 && !inString;
}

/**
 * Lê o conteúdo de um .env e devolve pares [chave, valor].
 *
 * Valores JSON podem ocupar várias linhas (ex.: GOOGLE_CREDENTIALS), o que é
 * comum ao colar o JSON da conta de serviço diretamente no .env.
 */
export function parseEnvContent(content = '') {
  const lines = String(content).split(/\r?\n/);
  const entries = [];

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;

    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();

    if (value.startsWith('{') || value.startsWith('[')) {
      let buffer = value;
      let cursor = i;

      while (!isBalancedJson(buffer) && cursor + 1 < lines.length) {
        cursor += 1;
        buffer += `\n${lines[cursor]}`;
      }

      value = buffer;
      i = cursor;
    }

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    entries.push([key, value]);
  }

  return entries;
}

export function loadLocalEnv(envFile = path.join(PROJECT_ROOT, '.env')) {
  if (!fs.existsSync(envFile)) return;

  const entries = parseEnvContent(fs.readFileSync(envFile, 'utf-8'));

  for (const [key, value] of entries) {
    if (!process.env[key]) process.env[key] = value;
  }
}
