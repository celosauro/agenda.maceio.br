import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ApiError } from './http-error.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Raiz do repositório, independente do cwd (npm -w roda com cwd no workspace). */
export const REPO_ROOT = path.resolve(HERE, '../../..');

export const EVENTS_FILE = 'src/data/instagram-events.json';

/** Únicos arquivos que o admin pode gravar. */
export const MUTABLE_FILES = {
  overrides: 'src/data/event-overrides.json',
  titles: 'src/data/editorial-titles.json',
  descriptions: 'src/data/editorial-descriptions.json',
  notes: 'src/data/editorial-notes.json',
  categories: 'src/data/category-overrides.json',
  hidden: 'src/data/hidden-event-ids.json',
  featured: 'src/data/featured-event-ids.json',
  dance: 'src/data/dance-style-overrides.json',
  campaigns: 'src/data/sponsored-campaigns.json',
};

export const ALLOWED_WRITE_FILES = new Set(Object.values(MUTABLE_FILES));

// Arquivos lidos pelo buildEvents que o admin apenas consulta na simulação.
const SIM_READ_ONLY_FILES = [EVENTS_FILE];

/** Miniaturas da lista: imagens da coleta, somente leitura. */
export const IMAGES_DIR = 'public/images/instagram';

/** Arquivos que o admin só lê (nunca grava). */
export const DANCE_STYLES_FILE = 'src/data/dance-styles.json';

const DEFAULTS = {
  overrides: () => ({}),
  titles: () => ({}),
  descriptions: () => ({}),
  notes: () => ({}),
  categories: () => ({}),
  hidden: () => [],
  featured: () => [],
  dance: () => ({}),
  campaigns: () => [],
};

const LIST_KEYS = ['hidden', 'featured', 'campaigns'];
const MAP_KEYS = ['overrides', 'titles', 'descriptions', 'notes', 'categories', 'dance'];

export function readJsonFile(root, relativePath, fallback) {
  const absolute = path.join(root, relativePath);
  if (!fs.existsSync(absolute)) {
    if (fallback !== undefined) return fallback;
    throw new ApiError(500, `Arquivo de dados não encontrado: ${relativePath}`);
  }
  try {
    return JSON.parse(fs.readFileSync(absolute, 'utf8'));
  } catch (error) {
    throw new ApiError(500, `JSON inválido em ${relativePath}: ${error.message}`);
  }
}

function hashMutableFiles(root) {
  const hash = crypto.createHash('sha256');
  for (const relativePath of Object.values(MUTABLE_FILES)) {
    hash.update(relativePath);
    hash.update('\0');
    const absolute = path.join(root, relativePath);
    if (fs.existsSync(absolute)) hash.update(fs.readFileSync(absolute));
    hash.update('\0');
  }
  return hash.digest('hex');
}

/** Lê os arquivos mutáveis e devolve a versão combinada para detectar conflitos. */
export function readMutableData(root) {
  const data = {};
  for (const [key, relativePath] of Object.entries(MUTABLE_FILES)) {
    data[key] = readJsonFile(root, relativePath, DEFAULTS[key]());
  }
  for (const key of LIST_KEYS) {
    if (!Array.isArray(data[key])) {
      throw new ApiError(500, `${MUTABLE_FILES[key]} deve ser uma lista.`);
    }
  }
  for (const key of MAP_KEYS) {
    if (!data[key] || typeof data[key] !== 'object' || Array.isArray(data[key])) {
      throw new ApiError(500, `${MUTABLE_FILES[key]} deve ser um objeto.`);
    }
  }
  return { data, version: hashMutableFiles(root) };
}

export function cloneData(data) {
  return structuredClone(data);
}

export function serializeJson(data) {
  return `${JSON.stringify(data, null, 2)}\n`;
}

/** JSON em uma linha no estilo dos arquivos curados: `{ "a": ["X", "Y"], "b": 1 }`. */
function inlineJson(value) {
  if (Array.isArray(value)) return `[${value.map(inlineJson).join(', ')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${inlineJson(item)}`);
    return entries.length === 0 ? '{}' : `{ ${entries.join(', ')} }`;
  }
  return JSON.stringify(value);
}

const ENTRY_START_RE = /^ {2}("(?:[^"\\]|\\.)*"): (.*)$/;

function parsesAsJson(text) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Serializa preservando o layout de mapas "uma entrada por linha" (com linhas em
 * branco separando grupos), como category-overrides.json e
 * dance-style-overrides.json. Só as linhas das chaves alteradas mudam; chaves
 * novas entram no fim. Arquivos em outro formato usam o JSON padrão (2 espaços).
 */
export function serializeLike(previousText, data) {
  const canonical = serializeJson(data);
  if (typeof previousText !== 'string' || !data || typeof data !== 'object' || Array.isArray(data)) {
    return canonical;
  }
  let previous;
  try {
    previous = JSON.parse(previousText);
  } catch {
    return canonical;
  }
  if (!previous || typeof previous !== 'object' || Array.isArray(previous)) return canonical;
  if (previousText === serializeJson(previous)) return canonical;

  const lines = previousText.replace(/\n$/, '').split('\n');
  if (lines[0] !== '{' || lines.at(-1) !== '}') return canonical;
  const body = lines.slice(1, -1);
  const parsed = [];
  for (let index = 0; index < body.length; index += 1) {
    const line = body[index];
    if (line.trim() === '') {
      parsed.push({ blank: true });
      continue;
    }
    const match = ENTRY_START_RE.exec(line);
    if (!match) return canonical;
    let key;
    try {
      key = JSON.parse(match[1]);
    } catch {
      return canonical;
    }
    // A entrada pode ocupar várias linhas: junta até o valor fechar como JSON.
    const block = [line];
    let valueText = match[2];
    while (!parsesAsJson(valueText.replace(/,\s*$/, ''))) {
      index += 1;
      if (index >= body.length) return canonical;
      block.push(body[index]);
      valueText += `\n${body[index]}`;
    }
    parsed.push({ key, text: block.join('\n').replace(/,\s*$/, '') });
  }

  const out = [];
  const written = new Set();
  for (const item of parsed) {
    if (item.blank) {
      out.push(item);
      continue;
    }
    if (!Object.hasOwn(data, item.key)) continue;
    written.add(item.key);
    const unchanged = JSON.stringify(previous[item.key]) === JSON.stringify(data[item.key]);
    out.push({
      key: item.key,
      text: unchanged ? item.text : `  ${JSON.stringify(item.key)}: ${inlineJson(data[item.key])}`,
    });
  }
  for (const key of Object.keys(data)) {
    if (!written.has(key)) out.push({ key, text: `  ${JSON.stringify(key)}: ${inlineJson(data[key])}` });
  }

  // Remove linhas em branco nas pontas e repetidas.
  const compact = out.filter(
    (item, index) => !item.blank || (index > 0 && !out[index - 1].blank),
  );
  while (compact.length > 0 && compact[0].blank) compact.shift();
  while (compact.length > 0 && compact.at(-1).blank) compact.pop();

  const lastEntry = compact.findLastIndex((item) => !item.blank);
  const rendered = compact.map((item, index) =>
    item.blank ? '' : `${item.text}${index === lastEntry ? '' : ','}`,
  );
  const text = rendered.length === 0 ? '{}\n' : `{\n${rendered.join('\n')}\n}\n`;

  // Garantia: o texto gerado precisa representar exatamente os dados.
  try {
    if (JSON.stringify(JSON.parse(text)) !== JSON.stringify(data)) return canonical;
  } catch {
    return canonical;
  }
  return text;
}

/** Grava somente arquivos da allowlist, de forma atômica (tmp + rename). */
export function writeJsonFiles(root, updates) {
  for (const relativePath of Object.keys(updates)) {
    if (!ALLOWED_WRITE_FILES.has(relativePath)) {
      throw new ApiError(500, `Arquivo não permitido para escrita: ${relativePath}`);
    }
  }

  // Prepara todos os temporários antes do primeiro rename: uma falha de escrita
  // (disco cheio, permissão) não deixa evento e campanha gravados pela metade.
  const staged = [];
  let current = '';
  try {
    for (const [relativePath, data] of Object.entries(updates)) {
      current = relativePath;
      const absolute = path.join(root, relativePath);
      fs.mkdirSync(path.dirname(absolute), { recursive: true });
      const temp = path.join(
        path.dirname(absolute),
        `.${path.basename(absolute)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`,
      );
      const previousText = fs.existsSync(absolute) ? fs.readFileSync(absolute, 'utf8') : null;
      staged.push({ relativePath, absolute, temp });
      fs.writeFileSync(temp, serializeLike(previousText, data), 'utf8');
    }
    for (const { relativePath, absolute, temp } of staged) {
      current = relativePath;
      fs.renameSync(temp, absolute);
    }
  } catch (error) {
    for (const { temp } of staged) fs.rmSync(temp, { force: true });
    throw new ApiError(500, `Falha ao gravar ${current}: ${error.message}`);
  }
}

/**
 * Cria um repositório temporário com os JSONs necessários para rodar
 * `buildEvents` sobre um estado candidato sem gravar.
 */
export function withTempRepo(root, candidateData, callback) {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agenda-admin-'));
  try {
    fs.mkdirSync(path.join(tempRoot, 'src', 'data'), { recursive: true });
    for (const relativePath of SIM_READ_ONLY_FILES) {
      const source = path.join(root, relativePath);
      if (fs.existsSync(source)) {
        fs.copyFileSync(source, path.join(tempRoot, relativePath));
      }
    }
    for (const [key, relativePath] of Object.entries(MUTABLE_FILES)) {
      const target = path.join(tempRoot, relativePath);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, serializeJson(candidateData[key]), 'utf8');
    }
    return callback(tempRoot);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

/** Confere a versão enviada pelo cliente contra o estado atual do disco. */
export function assertVersion(root, providedVersion, { required = true } = {}) {
  if (!providedVersion) {
    if (required) throw new ApiError(400, 'Versão dos dados ausente; recarregue a página.');
    return;
  }
  const current = hashMutableFiles(root);
  if (providedVersion !== current) {
    throw new ApiError(
      409,
      'Os arquivos de dados mudaram no disco desde o carregamento. Recarregue a página.',
    );
  }
}

export function currentVersion(root) {
  return hashMutableFiles(root);
}

/** Lista de arquivos alterados entre dois estados mutáveis. */
export function changedFiles(before, after) {
  const changed = [];
  for (const [key, relativePath] of Object.entries(MUTABLE_FILES)) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      changed.push(relativePath);
    }
  }
  return changed;
}
