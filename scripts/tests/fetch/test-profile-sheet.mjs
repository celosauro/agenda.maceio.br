import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_PROFILES_SHEET,
  mergeProfileList,
  parseProfileRows,
  resolveSheetConfig,
  sheetRange,
} from '../../lib/profile-sheet.js';

test('lê uma coluna com URL, @handle e username, ignorando o cabeçalho', () => {
  const rows = [
    ['profile'],
    ['https://www.instagram.com/Alpha/'],
    ['@beta'],
    ['gamma'],
    [''],
    ['https://www.instagram.com/alpha'],
    ['linha inválida'],
  ];

  const { usernames, ignored } = parseProfileRows(rows);

  assert.deepEqual(usernames, ['alpha', 'beta', 'gamma']);
  assert.deepEqual(ignored, ['linha inválida']);
});

test('aceita lista de strings e reconhece variações de cabeçalho', () => {
  for (const header of ['profile', 'Perfil', 'URL', 'instagram', '@username']) {
    const { usernames } = parseProfileRows([header, 'https://www.instagram.com/um/']);
    assert.deepEqual(usernames, ['um']);
  }
});

test('não confunde uma URL válida na primeira linha com cabeçalho', () => {
  const { usernames } = parseProfileRows(['https://www.instagram.com/primeiro/']);
  assert.deepEqual(usernames, ['primeiro']);
});

test('une listas preservando a ordem e sem duplicatas', () => {
  const merged = mergeProfileList(
    ['https://www.instagram.com/beta/', '@alpha'],
    ['alpha', 'https://www.instagram.com/gamma/', 'beta'],
  );

  assert.deepEqual(merged, ['beta', 'alpha', 'gamma']);
});

test('monta o range escapando aspas no nome da aba', () => {
  assert.equal(sheetRange('Perfis', 'A2:A'), "'Perfis'!A2:A");
  assert.equal(sheetRange("Perfis d'água", 'A1'), "'Perfis d''água'!A1");
});

test('exige as variáveis do Google com mensagem clara', () => {
  assert.throws(
    () => resolveSheetConfig({}),
    /GOOGLE_PROFILES_SPREADSHEET_ID \(ou GOOGLE_SPREADSHEET_ID\) e GOOGLE_CREDENTIALS/,
  );
  assert.throws(
    () => resolveSheetConfig({ GOOGLE_SPREADSHEET_ID: 'id' }),
    /GOOGLE_CREDENTIALS/,
  );
});

test('usa a planilha de perfis separada quando configurada', () => {
  const config = resolveSheetConfig({
    GOOGLE_PROFILES_SPREADSHEET_ID: 'perfis',
    GOOGLE_SPREADSHEET_ID: 'eventos',
    GOOGLE_CREDENTIALS: '{"type":"service_account"}',
  });

  assert.equal(config.spreadsheetId, 'perfis');
});

test('cai para GOOGLE_SPREADSHEET_ID quando não há planilha separada', () => {
  const config = resolveSheetConfig({
    GOOGLE_SPREADSHEET_ID: 'eventos',
    GOOGLE_CREDENTIALS: '{"type":"service_account"}',
  });

  assert.equal(config.spreadsheetId, 'eventos');
});

test('rejeita credenciais que não são JSON', () => {
  assert.throws(
    () =>
      resolveSheetConfig({
        GOOGLE_SPREADSHEET_ID: 'id',
        GOOGLE_CREDENTIALS: 'não-json',
      }),
    /GOOGLE_CREDENTIALS inválido/,
  );
});

test('usa "Perfis" como aba padrão', () => {
  const config = resolveSheetConfig({
    GOOGLE_SPREADSHEET_ID: 'planilha',
    GOOGLE_CREDENTIALS: '{"type":"service_account"}',
  });

  assert.equal(config.sheetName, DEFAULT_PROFILES_SHEET);
  assert.equal(config.spreadsheetId, 'planilha');
  assert.equal(config.credentials.type, 'service_account');
});

test('permite sobrescrever o nome da aba', () => {
  const config = resolveSheetConfig({
    GOOGLE_SPREADSHEET_ID: 'planilha',
    GOOGLE_CREDENTIALS: '{"type":"service_account"}',
    GOOGLE_PROFILES_SHEET_NAME: 'Perfis 2026',
  });

  assert.equal(config.sheetName, 'Perfis 2026');
});
