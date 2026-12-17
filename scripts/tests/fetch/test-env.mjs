import test from 'node:test';
import assert from 'node:assert/strict';

import { parseEnvContent } from '../../lib/env.js';

test('lê variáveis simples, ignora comentários e linhas inválidas', () => {
  const content = `
# comentário
APIFY_TOKEN=abc123
SITE_URL=https://agenda.maceio.br

sem_igual
  `;

  assert.deepEqual(parseEnvContent(content), [
    ['APIFY_TOKEN', 'abc123'],
    ['SITE_URL', 'https://agenda.maceio.br'],
  ]);
});

test('remove aspas simples e duplas', () => {
  const entries = parseEnvContent(`A="valor com espaço"\nB='outro'`);

  assert.deepEqual(entries, [
    ['A', 'valor com espaço'],
    ['B', 'outro'],
  ]);
});

test('aceita JSON multilinha em uma variável', () => {
  const content = `GOOGLE_CREDENTIALS={
  "type": "service_account",
  "note": "contém } e { dentro da string",
  "private_key": "linha1\\nlinha2"
}
DEPOIS=ok`;

  const entries = parseEnvContent(content);
  const credentials = entries.find(([key]) => key === 'GOOGLE_CREDENTIALS')[1];

  assert.doesNotThrow(() => JSON.parse(credentials));
  assert.equal(JSON.parse(credentials).type, 'service_account');
  assert.equal(JSON.parse(credentials).note, 'contém } e { dentro da string');
  assert.deepEqual(entries.find(([key]) => key === 'DEPOIS'), ['DEPOIS', 'ok']);
});

test('não engole variáveis seguintes quando o JSON fecha na mesma linha', () => {
  const entries = parseEnvContent(
    'GOOGLE_CREDENTIALS={"type":"service_account"}\nGOOGLE_SPREADSHEET_ID=planilha',
  );

  assert.deepEqual(entries, [
    ['GOOGLE_CREDENTIALS', '{"type":"service_account"}'],
    ['GOOGLE_SPREADSHEET_ID', 'planilha'],
  ]);
});

test('JSON não fechado consome até o fim sem entrar em loop', () => {
  const entries = parseEnvContent('GOOGLE_CREDENTIALS={\n  "type": "service_account"');

  assert.equal(entries.length, 1);
  assert.equal(entries[0][0], 'GOOGLE_CREDENTIALS');
  assert.throws(() => JSON.parse(entries[0][1]));
});
