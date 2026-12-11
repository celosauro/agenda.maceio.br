/**
 * Fonte de perfis do Instagram em Google Sheets.
 *
 * A aba (padrão "Perfis") tem apenas uma coluna com a URL, @handle ou username.
 * A linha 1 pode conter um cabeçalho ("profile", "perfil", "url"...), que é
 * ignorado.
 */
import { google } from 'googleapis';

import { normalizeUsername } from './profile-sync.js';

export const DEFAULT_PROFILES_SHEET = 'Perfis';
export const DEFAULT_CURATED_POSTS_SHEET = 'Posts';
export const READONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
export const WRITE_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

/**
 * Cabeçalho criado quando a aba `Posts` ainda não existe. A ordem também é a
 * usada pelo parser quando a aba não tem cabeçalho.
 */
export const CURATED_POST_HEADERS = [
  'url',
  'perfil',
  'categoria',
  'local',
  'endereco',
  'observacao',
  'expira_em',
  'ativo',
];

const HEADER_LABELS = new Set([
  'profile',
  'profiles',
  'perfil',
  'perfis',
  'url',
  'urls',
  'instagram',
  'link',
  'links',
  'username',
]);

/**
 * Monta o range A1 escapando o nome da aba entre aspas simples.
 */
export function sheetRange(sheetName, cells) {
  const escaped = String(sheetName).replace(/'/g, "''");
  return `'${escaped}'!${cells}`;
}

function cellValue(row) {
  if (Array.isArray(row)) return String(row[0] ?? '').trim();
  return String(row ?? '').trim();
}

function isHeaderRow(row) {
  const value = cellValue(row).replace(/^@/, '').toLowerCase();
  return HEADER_LABELS.has(value);
}

/**
 * Converte as linhas da planilha em usernames únicos.
 *
 * Aceita `values` no formato do Google Sheets (`[['url'], ...]`) ou uma lista
 * de strings. Linhas vazias são ignoradas, a primeira linha de cabeçalho é
 * descartada e linhas inválidas são reportadas em `ignored`.
 */
export function parseProfileRows(rows = []) {
  const usernames = [];
  const ignored = [];
  let firstDataRow = true;

  rows.forEach((row) => {
    const raw = cellValue(row);
    if (!raw) return;

    if (firstDataRow) {
      firstDataRow = false;
      if (isHeaderRow(row)) return;
    }

    const username = normalizeUsername(raw);
    if (!username) {
      ignored.push(raw);
      return;
    }

    if (!usernames.includes(username)) usernames.push(username);
  });

  return { usernames, ignored };
}

/**
 * Une listas de usernames preservando a ordem da primeira e sem repetições.
 */
export function mergeProfileList(existing = [], additions = []) {
  const merged = [];

  for (const value of [...existing, ...additions]) {
    const username = normalizeUsername(value);
    if (username && !merged.includes(username)) merged.push(username);
  }

  return merged;
}

/**
 * Valida e extrai a configuração da planilha a partir do ambiente.
 * Falha com mensagem explícita quando algo obrigatório está faltando.
 *
 * `sheetEnvKey` e `defaultSheetName` permitem reutilizar a configuração para
 * outras abas (ex.: a aba `Posts`, dos posts curados).
 */
export function resolveSheetConfig(
  env = process.env,
  { sheetEnvKey = 'GOOGLE_PROFILES_SHEET_NAME', defaultSheetName = DEFAULT_PROFILES_SHEET } = {},
) {
  const spreadsheetId = String(
    env.GOOGLE_PROFILES_SPREADSHEET_ID || env.GOOGLE_SPREADSHEET_ID || '',
  ).trim();
  const sheetName = String(env[sheetEnvKey] || defaultSheetName).trim();
  const credentialsRaw = String(env.GOOGLE_CREDENTIALS || '').trim();

  const missing = [];
  if (!spreadsheetId) missing.push('GOOGLE_PROFILES_SPREADSHEET_ID (ou GOOGLE_SPREADSHEET_ID)');
  if (!credentialsRaw) missing.push('GOOGLE_CREDENTIALS');

  if (missing.length > 0) {
    throw new Error(
      `Google Sheets não configurado. Defina ${missing.join(' e ')} ` +
        '(no .env ou como secret/variável de ambiente) para ler a planilha. ' +
        'A planilha precisa estar compartilhada com a conta de serviço.',
    );
  }

  let credentials;
  try {
    credentials = JSON.parse(credentialsRaw);
  } catch {
    throw new Error('GOOGLE_CREDENTIALS inválido: o conteúdo não é um JSON válido.');
  }

  return { credentials, spreadsheetId, sheetName };
}

/** Configuração da aba de posts curados (mesma planilha dos perfis). */
export function resolveCuratedSheetConfig(env = process.env) {
  return resolveSheetConfig(env, {
    sheetEnvKey: 'GOOGLE_CURATED_POSTS_SHEET_NAME',
    defaultSheetName: DEFAULT_CURATED_POSTS_SHEET,
  });
}

function createSheetsClient(credentials, scopes) {
  const auth = new google.auth.GoogleAuth({ credentials, scopes });
  return google.sheets({ version: 'v4', auth });
}

/**
 * Lê um intervalo da planilha. O range é relativo à aba (ex.: `A1:H`).
 */
export async function fetchSheetRows({
  credentials,
  spreadsheetId,
  sheetName,
  range = 'A1:Z',
  scope = READONLY_SCOPE,
}) {
  const sheets = createSheetsClient(credentials, [scope]);

  try {
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: sheetRange(sheetName, range),
    });

    return response.data.values || [];
  } catch (error) {
    if (/unable to parse range/i.test(error.message)) {
      throw new Error(
        `Aba "${sheetName}" não encontrada na planilha. ` +
          'Crie a aba ou ajuste o nome configurado no ambiente.',
      );
    }

    throw error;
  }
}

/**
 * Lê as linhas de dados (a partir da linha 2) da aba de perfis.
 */
export async function fetchProfileRows({ credentials, spreadsheetId, sheetName }) {
  return fetchSheetRows({ credentials, spreadsheetId, sheetName, range: 'A2:A' });
}

/**
 * Lê a aba de posts curados, incluindo o cabeçalho (quando existir).
 */
export async function fetchCuratedPostRows({ credentials, spreadsheetId, sheetName }) {
  return fetchSheetRows({ credentials, spreadsheetId, sheetName, range: 'A1:H' });
}

/**
 * Lê e normaliza os usernames da planilha.
 */
export async function loadProfileUsernames(env = process.env) {
  const config = resolveSheetConfig(env);
  const rows = await fetchProfileRows(config);
  const { usernames, ignored } = parseProfileRows(rows);

  return { usernames, ignored, sheetName: config.sheetName };
}

/**
 * Garante que a aba exista, criando-a se necessário.
 */
export async function ensureSheet({ credentials, spreadsheetId, sheetName }) {
  const sheets = createSheetsClient(credentials, [WRITE_SCOPE]);

  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: 'sheets.properties.title',
  });

  const exists = (meta.data.sheets || []).some(
    (sheet) => sheet.properties?.title === sheetName,
  );

  if (exists) return false;

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [{ addSheet: { properties: { title: sheetName } } }],
    },
  });

  return true;
}

export async function ensureProfileSheet({ credentials, spreadsheetId, sheetName }) {
  return ensureSheet({ credentials, spreadsheetId, sheetName });
}

/**
 * Cria a aba de posts curados (se necessário) e grava o cabeçalho.
 * Não apaga dados existentes: use apenas quando a aba estiver ausente/vazia.
 */
export async function writeCuratedPostSheet({ credentials, spreadsheetId, sheetName }) {
  const created = await ensureSheet({ credentials, spreadsheetId, sheetName });
  const sheets = createSheetsClient(credentials, [WRITE_SCOPE]);

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: sheetRange(sheetName, 'A1'),
    valueInputOption: 'RAW',
    requestBody: { values: [CURATED_POST_HEADERS] },
  });

  return { created };
}

/**
 * Escreve a lista de perfis na planilha (cabeçalho + uma URL por linha) e
 * limpa linhas antigas que sobrarem abaixo.
 */
export async function writeProfileSheet({ credentials, spreadsheetId, sheetName, usernames }) {
  const created = await ensureProfileSheet({ credentials, spreadsheetId, sheetName });
  const sheets = createSheetsClient(credentials, [WRITE_SCOPE]);

  const values = [
    ['profile'],
    ...usernames.map((username) => [`https://www.instagram.com/${username}/`]),
  ];

  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: sheetRange(sheetName, 'A1'),
    valueInputOption: 'RAW',
    requestBody: { values },
  });

  // Remove sobras de uma lista anterior maior.
  await sheets.spreadsheets.values.clear({
    spreadsheetId,
    range: sheetRange(sheetName, `A${values.length + 1}:A`),
  });

  return { created, written: usernames.length };
}
